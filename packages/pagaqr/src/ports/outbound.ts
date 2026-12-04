import type { GatewayProfile, PagaqrConfig } from "../core/config.js";
import type { DecisionProfile, IncidentReason, PaymentDecision, VerifiedNotice } from "../core/decision.js";
import type { Centavos } from "../core/money.js";
import type { PaymentState } from "../core/payment.js";

// Outbound ports: what pagaqr needs from the outside world. Adapters implement
// them; the core never imports an adapter. Every persistence operation is
// atomic and named after the guarantee it gives — there is deliberately no
// generic read-then-save pair, because that pair is exactly how a payment gets
// confirmed twice under concurrency.

export type OrderId = string & { readonly __brand: "OrderId" };
export type AttemptId = string & { readonly __brand: "AttemptId" };
export type Channel = "qr" | "push";

/** The store's view of an order at the moment a charge is requested. */
export interface OrderSnapshot {
  readonly orderId: OrderId;
  /** Grows every time the order changes, so a charge for an older version is never applied to it. */
  readonly version: number;
  /** Always greater than zero: a store never asks to charge an empty order. */
  readonly total: Centavos;
  /** A cancelled order is never confirmed; a payment for it becomes an incident. */
  readonly cancelled: boolean;
}

export interface OrderSnapshotPort {
  getOrderSnapshot(orderId: OrderId): Promise<OrderSnapshot | undefined>;
}

export interface ChargeAttempt {
  readonly attemptId: AttemptId;
  readonly orderId: OrderId;
  readonly orderVersion: number;
  readonly amount: Centavos;
  readonly channel: Channel;
  readonly state: PaymentState;
  /** The charge the gateway assigned; null until it accepts the request. */
  readonly chargeId: string | null;
  readonly expiresAt: Date;
  /** When the attempt was reserved, by the store's clock. */
  readonly createdAt: Date;
  /** A newer version of the order, or its cancellation, cancels the attempt. */
  readonly cancelled: boolean;
}

export type ReserveChargeResult =
  | { readonly reserved: true; readonly attempt: ChargeAttempt }
  | {
      readonly reserved: false;
      readonly reason:
        | "active_attempt"
        | "push_limit"
        | "store_limit"
        | "order_already_paid"
        | "order_cancelled"
        | "order_changed";
    };

/** What applying a decided notice or reconciliation did, in one transaction. */
export type ApplyResult =
  | "confirmed"
  | "not_pending"
  | "already_confirmed"
  | "duplicate_payment"
  | "stale_order_version"
  | "amount_short"
  | "amount_excess"
  | "unknown_attempt"
  | "incident"
  | "duplicate";

/** A decision that settles something; a pending one is never applied. */
export type SettlingDecision = Exclude<PaymentDecision, { kind: "pending" }>;

/** The order to deliver, written in the same transaction as the confirmation. */
export interface FulfillmentOrder {
  readonly orderId: OrderId;
  readonly transactionId: string;
  readonly amount: Centavos;
}

export type OrderTimelineKind =
  | "attempt_reserved"
  | "charge_issued"
  | "charge_uncertain"
  | "charge_failed"
  | "attempt_cancelled"
  | "attempt_expired"
  | "payment_confirmed"
  | "incident_recorded"
  | "fulfillment_queued"
  | "fulfillment_acknowledged"
  | "incident_resolved";

export interface OrderTimelineEntry {
  readonly kind: OrderTimelineKind;
  readonly occurredAt: Date;
  readonly channel: Channel | null;
  readonly amount: Centavos | null;
  readonly orderVersion: number | null;
  readonly reason: IncidentReason | "order_changed" | "order_cancelled" | null;
}

export interface AuthenticatedNoticeReceipt {
  readonly eventId: string;
  readonly receivedAt: Date;
  readonly bodySha256: string;
  readonly transactionId: string | null;
  readonly chargeId: string | null;
}

export interface RecentPaymentConfirmation {
  readonly orderId: OrderId;
  readonly orderVersion: number;
  readonly expiresAt: Date;
  readonly transactionId: string;
  readonly chargeId: string | null;
  readonly channel: Channel;
  readonly amount: Centavos;
}

export interface PersistencePort {
  /** Records an authenticated receipt without settling it. Rejects a different body for a known event id. */
  recordNoticeReceipt?(input: AuthenticatedNoticeReceipt): Promise<"conflict" | void>;

  /** Optional bounded sample for checking existing confirmations against authenticated provider evidence. */
  listRecentConfirmations?(input: {
    readonly since: Date;
    readonly limit: number;
    readonly orderId?: OrderId;
  }): Promise<readonly RecentPaymentConfirmation[]>;

  /** Reads committed transitions in insertion order. An unknown order has no entries. */
  getOrderTimeline(orderId: OrderId): Promise<readonly OrderTimelineEntry[]>;

  /**
   * Reserves the single active attempt of an order, counting the push send inside the same
   * transaction. An attempt past its expiry no longer blocks. A newer version of the order, or its
   * cancellation, cancels the active attempt, and that holds even when the reservation is refused.
   */
  reserveCharge(input: {
    readonly snapshot: OrderSnapshot;
    readonly channel: Channel;
    readonly phoneKey?: string;
    /**
     * At most `max` push sends to one phone key in any span of `windowMs`: the window slides with
     * each reservation and never resets at a fixed boundary. A push with a limit needs its
     * `phoneKey`; a limit it cannot count is an error.
     */
    readonly pushLimit?: { readonly max: number; readonly windowMs: number };
    /** At most `max` charges for the whole store in any span of `windowMs`, sliding the same way. */
    readonly storeLimit?: { readonly max: number; readonly windowMs: number };
    readonly expiresAt: Date;
    readonly now: Date;
  }): Promise<ReserveChargeResult>;

  /** The gateway accepted the charge request. */
  recordChargeIssued(input: { readonly attemptId: AttemptId; readonly chargeId: string }): Promise<void>;
  /** The request may have reached the gateway: no new charge until this attempt expires. */
  recordChargeUncertain(input: { readonly attemptId: AttemptId }): Promise<void>;
  /** The gateway rejected the request for certain: the order may be charged again. */
  recordChargeFailed(input: { readonly attemptId: AttemptId }): Promise<void>;

  /** Read-only lookup of an attempt; it cannot write. */
  findAttempt(
    query: { readonly attemptId: AttemptId } | { readonly chargeId: string } | { readonly orderId: OrderId },
  ): Promise<ChargeAttempt | undefined>;

  /**
   * Attempts whose notice may have been lost: issued or uncertain and not cancelled, plus those
   * that expired less than `graceMs` ago. If `pendingBefore` is set, an unissued reservation
   * at or before it can be recovered. One that already has an incident is never listed again.
   */
  listAttemptsToReconcile(input: {
    readonly now: Date;
    readonly graceMs: number;
    readonly pendingBefore?: Date;
  }): Promise<readonly ChargeAttempt[]>;

  /** The transaction that already confirmed the order, if any. */
  confirmedTransactionId(orderId: OrderId): Promise<string | null>;

  /**
   * Applies a decided notice in one transaction: the notice id is recorded once, and the
   * confirmation with its fulfillment order, or the incident, is written with it. A payment for an
   * attempt that is no longer pending answers `not_pending` and is kept as a late payment: money
   * that arrived is never discarded.
   */
  applyNotice(input: {
    readonly eventId: string;
    readonly receivedAt: Date;
    readonly receiptSha256?: string;
    readonly decidedAt?: Date;
    readonly attemptId: AttemptId;
    readonly decision: SettlingDecision;
  }): Promise<ApplyResult>;

  /**
   * Records, once, an authentic notice that settles nothing: an unknown shape or a charge this
   * store does not know. Its id is consumed like an applied notice's, and nothing transitions.
   */
  recordNotice(input: {
    readonly eventId: string;
    readonly receivedAt: Date;
    readonly receiptSha256?: string;
    readonly decidedAt?: Date;
    /** A payment that matches no attempt is kept as an incident, written with the notice. */
    readonly incident?: { readonly reason: IncidentReason; readonly transactionId: string };
  }): Promise<"recorded" | "duplicate">;

  /** Applies a decision the reconciler reached with the authenticated query, in one transaction. */
  applyReconciliation(input: {
    readonly attemptId: AttemptId;
    readonly decidedAt: Date;
    readonly decision: SettlingDecision;
    /** Authenticated charge matched by reference for a pending reservation. Links on confirmation. */
    readonly recoveredChargeId?: string;
  }): Promise<ApplyResult>;

  /**
   * Lends up to `limit` orders to fulfil for `leaseMs`. An order is handed out to one consumer at a
   * time, and again only if its lease runs out before it is acknowledged. Its attempt moves to
   * `fulfillment_queued` the first time.
   */
  takeFulfillmentOrders(input: {
    readonly limit: number;
    readonly leaseMs: number;
    readonly now: Date;
  }): Promise<readonly FulfillmentOrder[]>;
  /** Closes an order at the time provided by the caller. Repeated acknowledgements leave it closed. */
  acknowledgeFulfillment(input: { readonly orderId: OrderId; readonly now: Date }): Promise<void>;

  /**
   * The incidents still pending, in the order they were recorded: money that arrived and was not
   * confirmed. A limit that is not a positive whole number is an error.
   */
  listIncidents(input: { readonly limit: number }): Promise<readonly PaymentIncident[]>;

  /** Marks an incident resolved, so it is not listed again; resolving it twice keeps the first. */
  resolveIncident(input: { readonly incidentId: string; readonly now: Date }): Promise<void>;
}

/** A payment kept aside instead of confirmed; the store resolves it, usually with a refund. */
export interface PaymentIncident {
  /** Stable while the incident exists; the store passes it back to resolve it. */
  readonly incidentId: string;
  readonly reason: IncidentReason;
  /** The order of the attempt it belongs to; null for a payment that matched no attempt. */
  readonly orderId: OrderId | null;
  readonly attemptId: AttemptId | null;
  readonly transactionId: string | null;
  readonly recordedAt: Date;
}

/** The outcome of a charge request. Only a definite rejection proves that no charge exists. */
export type CreateChargeResult =
  | {
      readonly kind: "created";
      readonly chargeId: string;
      readonly qrString?: string;
      readonly qrImage?: string;
    }
  | { readonly kind: "rejected"; readonly status: number }
  | { readonly kind: "uncertain" };

/** A CoDi payment gateway. pagaqr ships an adapter for the hackathon's gateway. */
export interface PaymentGatewayPort {
  /** The gateway's own vocabulary, which the core needs to recognise a payment of each channel. */
  readonly profile: DecisionProfile & Partial<Pick<GatewayProfile, "testClabes" | "isTestWebhookSecret">>;
  /** The base URL configured for all gateway requests, before transport normalization. */
  readonly baseUrl: string;
  /** The bank account every charge it creates is paid into. */
  readonly bankAccountId: string;
  /**
   * Whether `candidate` is the credential this gateway authenticates with. It compares without
   * exposing its own credential; an empty candidate never matches.
   */
  isCredential(candidate: string): boolean;
  /** Reads a notice whose signature was already verified; undefined if it is not one of the gateway's. */
  parseNotice(body: string): VerifiedNotice | undefined;
  createQrCharge(input: {
    readonly amount: Centavos;
    readonly reference: string;
    readonly expiresInSeconds: number;
  }): Promise<CreateChargeResult>;
  createPushCharge(input: {
    readonly amount: Centavos;
    readonly phone: string;
    readonly reference: string;
    readonly expiresInSeconds: number;
  }): Promise<CreateChargeResult>;
  /** The authenticated query of one transaction; a failure is no evidence, never an error. */
  getTransaction(transactionId: string): Promise<GatewayTransaction | undefined>;
  /** One page of the paid transactions of a bank account, newest first. */
  listAccountTransactions(input: {
    readonly bankAccountId: string;
    readonly cursor?: string;
  }): Promise<
    { readonly items: readonly GatewayTransaction[]; readonly nextCursor: string | null } | undefined
  >;
  /**
   * The bank account as the gateway knows it, to check it at startup. "not_found" is only an exact
   * 404 from the gateway; any other failure is undefined.
   */
  getBankAccount(
    bankAccountId: string,
  ): Promise<{ readonly clabe: string; readonly active: boolean } | "not_found" | undefined>;
}

/**
 * A transaction as reported by the gateway's authenticated query. Amounts are the literals of
 * the JSON numbers, exactly as they appear in the raw body: the core validates that each one is
 * an exact number of cents before converting it. A missing breakdown field stays missing.
 */
export interface GatewayTransaction {
  readonly transactionId: string;
  readonly status: string;
  readonly paymentMethod: string;
  readonly payableType: string;
  readonly currency: string;
  readonly amount: string;
  readonly base?: string;
  readonly tip?: string;
  readonly fee?: string;
  readonly applicationFee?: string;
  readonly chargeId?: string;
  /** The reference the attempt sent with its charge; absent when the charge carried none. */
  readonly reference?: string;
  readonly bankAccountId?: string;
  readonly paidAt?: Date;
}

/** Verifies a notice's signature over the raw bytes, before anything reads it. */
export type NoticeVerifierPort = (input: {
  readonly rawBody: Uint8Array;
  readonly headers: Readonly<Record<string, string>>;
}) =>
  | { readonly ok: true; readonly eventId: string; readonly body: string }
  | { readonly ok: false; readonly status: 401 | 413 };

export interface ClockPort {
  now(): Date;
}

/** Logs only allow-listed fields: never bodies, secrets, phone numbers or CLABEs. */
export interface LoggerPort {
  event(name: string, fields: Readonly<Record<string, string | number | boolean>>): void;
}

/** What the shell resolves for pagaqr: the configuration the core validates, and the key kept apart from it. */
export interface ConfigPort {
  readonly config: PagaqrConfig;
  readonly apiKey: string;
  readonly apiKeyId: string;
}

/** Re-exported so an adapter can name an incident without importing the core directly. */
export type { IncidentReason };
