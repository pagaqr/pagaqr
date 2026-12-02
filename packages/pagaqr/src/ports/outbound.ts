import type { Centavos } from "../core/money.js";
import type { IncidentReason } from "../core/decision.js";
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
  readonly expiresAt: Date;
  readonly peyChargeId?: string;
}

export type ReserveChargeResult =
  | { readonly reserved: true; readonly attempt: ChargeAttempt }
  | { readonly reserved: false; readonly reason: "active_attempt" | "push_limit" | "order_already_paid" };

export type ConfirmResult =
  | { readonly confirmed: true }
  | { readonly confirmed: false; readonly reason: "not_pending" | "already_confirmed" };

export interface PersistencePort {
  /** Reserves the single active attempt of an order and counts the push send, in one transaction. */
  reserveCharge(input: {
    readonly snapshot: OrderSnapshot;
    readonly channel: Channel;
    readonly phoneKey?: string;
    readonly expiresAt: Date;
    readonly now: Date;
  }): Promise<ReserveChargeResult>;

  /** Records a notice id exactly once; a replay reports "duplicate". */
  recordEventOnce(eventId: string, receivedAt: Date): Promise<"recorded" | "duplicate">;

  /** Confirms the attempt only if it is still pending, writing the fulfillment order in the same transaction. */
  confirmIfPending(input: {
    readonly attemptId: AttemptId;
    readonly transactionId: string;
    readonly amount: Centavos;
    readonly confirmedAt: Date;
  }): Promise<ConfirmResult>;

  /** Records an incident with its reason; it never confirms nor fulfills an order. */
  recordIncident(input: {
    readonly attemptId?: AttemptId;
    readonly transactionId?: string;
    readonly reason: IncidentReason;
    readonly recordedAt: Date;
  }): Promise<void>;

  /** Read-only lookup of an attempt; it cannot write. */
  findAttempt(
    query: { readonly attemptId: AttemptId } | { readonly peyChargeId: string },
  ): Promise<ChargeAttempt | undefined>;

  /** Counts push sends to a phone key inside a time window, for the anti-spam limit. */
  countPushWithinWindow(phoneKey: string, since: Date): Promise<number>;
}

/** A CoDi payment gateway. pey is the adapter used by the hackathon. */
export interface PaymentGatewayPort {
  createQrCharge(input: {
    readonly amount: Centavos;
    readonly reference: string;
    readonly expiresInSeconds: number;
  }): Promise<{ readonly chargeId: string; readonly qrPayload: string }>;
  createPushCharge(input: {
    readonly amount: Centavos;
    readonly phone: string;
    readonly reference: string;
    readonly expiresInSeconds: number;
  }): Promise<{ readonly chargeId: string }>;
  getTransaction(transactionId: string): Promise<GatewayTransaction | undefined>;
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
  readonly bankAccountId?: string;
  readonly paidAt?: Date;
}

export interface ClockPort {
  now(): Date;
}

/** Logs only allow-listed fields: never bodies, secrets, phone numbers or CLABEs. */
export interface LoggerPort {
  event(name: string, fields: Readonly<Record<string, string | number | boolean>>): void;
}

/** Configuration and secrets, resolved by the shell; the webhook accepts a list of secrets during a rotation. */
export interface ConfigPort {
  readonly peyApiKey: string;
  readonly webhookSecrets: readonly string[];
  readonly bankAccountId: string;
  readonly environment: "production" | "test";
}
