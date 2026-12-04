import { createHmac } from "node:crypto";
import type { PagaqrConfig } from "../core/config.js";
import type { StoreAccount } from "../core/decision.js";
import type { PaymentState } from "../core/payment.js";
import type { DiagnosticLoggerPort } from "../ports/diagnostics.js";
import type { PagaqrInboundPort, StartChargeResult } from "../ports/inbound.js";
import type {
  Channel,
  ClockPort,
  CreateChargeResult,
  NoticeVerifierPort,
  OrderId,
  OrderSnapshotPort,
  PaymentGatewayPort,
  PersistencePort,
} from "../ports/outbound.js";
import { createNoticeHandler } from "./notice-handler.js";
import { createReconciler } from "./reconciler.js";

/** A cap of `max` events in any span of `windowMs`. */
export interface RateLimit {
  readonly max: number;
  readonly windowMs: number;
}

export interface PagaqrLimits {
  /** Push requests to one phone. */
  readonly push: RateLimit;
  /** Charges the whole store starts. */
  readonly store: RateLimit;
  /** A switch to stop new charges without redeploying. */
  readonly chargesEnabled: boolean;
}

/** The documented defaults: three pushes to a phone per 10 minutes, 60 charges per store per hour. */
export const DEFAULT_LIMITS: PagaqrLimits = {
  push: { max: 3, windowMs: 10 * 60_000 },
  store: { max: 60, windowMs: 60 * 60_000 },
  chargesEnabled: true,
};

export interface PagaqrDeps {
  readonly config: PagaqrConfig;
  readonly verifyNotice: NoticeVerifierPort;
  readonly gateway: PaymentGatewayPort;
  readonly persistence: PersistencePort;
  readonly orders: OrderSnapshotPort;
  readonly store: StoreAccount;
  readonly clock: ClockPort;
  readonly logger: DiagnosticLoggerPort;
  /** The store's secret for the keyed hash of a phone number; at least 32 bytes. */
  readonly phoneKeySecret: string;
  readonly limits?: {
    readonly push?: RateLimit;
    readonly store?: RateLimit;
    readonly chargesEnabled?: boolean;
  };
}

const MIN_SECRET_BYTES = 32;

/** The states of an attempt that still holds the order: the buyer is told its channel. */
const LIVE_STATES: ReadonlySet<PaymentState> = new Set(["pending", "charge_issued", "charge_uncertain"]);

/** How long a consumer holds an order to fulfil before it is handed out again. */
const FULFILLMENT_LEASE_MS = 5 * 60_000;

/** The phone becomes a keyed hash before it reaches storage; the number itself is never stored. */
const phoneKeyOf = (secret: string, phone: string) =>
  createHmac("sha256", secret).update(phone.replace(/\D/g, "")).digest("hex");

function checkLimit(name: string, limit: RateLimit): void {
  if (
    !Number.isSafeInteger(limit.max) ||
    limit.max < 1 ||
    !Number.isSafeInteger(limit.windowMs) ||
    limit.windowMs < 1
  ) {
    throw new Error(`The ${name} limit needs a positive whole max and window`);
  }
}

/**
 * Builds what a store calls for every payment, wired in an order it cannot change. Every
 * guarantee lives in the adapters it receives; this only composes them.
 */
export function createPagaqrPort(deps: PagaqrDeps): PagaqrInboundPort {
  if (new TextEncoder().encode(deps.phoneKeySecret).byteLength < MIN_SECRET_BYTES) {
    throw new Error(`The phone key secret needs at least ${String(MIN_SECRET_BYTES)} bytes`);
  }
  const limits: PagaqrLimits = { ...DEFAULT_LIMITS, ...deps.limits };
  checkLimit("push", limits.push);
  checkLimit("store", limits.store);

  const handleNotice = createNoticeHandler({
    verifyNotice: deps.verifyNotice,
    gateway: deps.gateway,
    persistence: deps.persistence,
    orders: deps.orders,
    store: deps.store,
    clock: deps.clock,
    logger: deps.logger,
  });

  /**
   * Charges an order for the amount of its snapshot on the server, never one the caller sends.
   * The attempt is reserved in the database before the gateway is called, so a second charge
   * never goes out while the first is unresolved, whatever instance handles the request.
   */
  async function startCharge(input: {
    readonly orderId: OrderId;
    readonly channel: Channel;
    readonly phone?: string;
    readonly expectedVersion?: number;
  }): Promise<StartChargeResult> {
    const snapshot = await deps.orders.getOrderSnapshot(input.orderId);
    if (!snapshot) return { kind: "rejected", reason: "order_not_found" };
    if (!limits.chargesEnabled) return { kind: "rejected", reason: "charges_disabled" };
    const phone = input.channel === "push" ? input.phone : undefined;
    if (input.channel === "push" && (phone === undefined || phone === "")) {
      throw new Error("A push charge needs the buyer's phone");
    }
    if (snapshot.cancelled) return { kind: "rejected", reason: "order_cancelled" };
    // Checked against the one snapshot this charge reserves and bills, never a fresh read.
    if (input.expectedVersion !== undefined && snapshot.version !== input.expectedVersion) {
      return { kind: "rejected", reason: "order_changed" };
    }
    if (!Number.isSafeInteger(snapshot.total) || snapshot.total < 1) {
      return { kind: "rejected", reason: "invalid_total" };
    }
    const amount = snapshot.total;
    const expiresInSeconds =
      input.channel === "push" ? deps.config.pushExpirationSeconds : deps.config.qrExpirationSeconds;
    const now = deps.clock.now();
    const expiresAt = new Date(now.getTime() + expiresInSeconds * 1000);
    const phoneKey = phone === undefined ? undefined : phoneKeyOf(deps.phoneKeySecret, phone);
    const reserved = await deps.persistence.reserveCharge({
      snapshot,
      channel: input.channel,
      ...(phoneKey === undefined ? {} : { phoneKey, pushLimit: limits.push }),
      storeLimit: limits.store,
      expiresAt,
      now,
    });
    if (!reserved.reserved) {
      if (reserved.reason === "push_limit") deps.logger.event("push_limit", {});
      return { kind: "rejected", reason: reserved.reason };
    }
    const { attemptId } = reserved.attempt;
    // The attempt id travels as the charge's concept and comes back in the query.
    const reference: string = attemptId;
    let charge: CreateChargeResult;
    try {
      charge =
        phone === undefined
          ? await deps.gateway.createQrCharge({ amount, reference, expiresInSeconds })
          : await deps.gateway.createPushCharge({ amount, phone, reference, expiresInSeconds });
    } catch (cause) {
      // The provider may already have received the request when the transport fails.
      deps.logger.error(cause);
      charge = { kind: "uncertain" };
    }
    if (charge.kind === "rejected") {
      await deps.persistence.recordChargeFailed({ attemptId });
      return { kind: "rejected", reason: "gateway_rejected" };
    }
    if (charge.kind === "uncertain") {
      await deps.persistence.recordChargeUncertain({ attemptId });
      return { kind: "uncertain", expiresAt };
    }
    await deps.persistence.recordChargeIssued({ attemptId, chargeId: charge.chargeId });
    if (phone !== undefined) return { kind: "push_sent", expiresAt };
    // The adapter answers uncertain for a QR without its payload; this keeps the type honest.
    if (charge.qrString === undefined) return { kind: "uncertain", expiresAt };
    return {
      kind: "qr",
      chargeId: charge.chargeId,
      qrPayload: charge.qrString,
      ...(charge.qrImage === undefined ? {} : { qrImage: charge.qrImage }),
      expiresAt,
    };
  }

  return {
    startCharge,
    handlePaymentNotice: (input) => handleNotice(input),
    listIncidents: (input) => deps.persistence.listIncidents(input),
    getOrderTimeline: (orderId) => deps.persistence.getOrderTimeline(orderId),
    resolveIncident: (incidentId) => deps.persistence.resolveIncident({ incidentId, now: deps.clock.now() }),
    takeOrdersToFulfill: (limit) =>
      deps.persistence.takeFulfillmentOrders({ limit, leaseMs: FULFILLMENT_LEASE_MS, now: deps.clock.now() }),
    acknowledgeFulfilled: (orderId) =>
      deps.persistence.acknowledgeFulfillment({ orderId, now: deps.clock.now() }),
    reconcile: createReconciler(deps),
    /** Read from storage and the store's snapshot only: a status page never reaches the gateway. */
    async getOrderStatus(orderId, selection) {
      const confirmed = await deps.persistence.confirmedTransactionId(orderId);
      if (selection) {
        if (confirmed !== null) return undefined;
        const charge = await deps.persistence.findAttempt(selection);
        if (!charge || charge.orderId !== orderId || charge.cancelled) return undefined;
        // A charge speaks only for the version of the order it was issued for, while the order stays open.
        const current = await deps.orders.getOrderSnapshot(orderId);
        if (!current || current.cancelled || current.version !== charge.orderVersion) return undefined;
        return { state: charge.state };
      }
      if (confirmed !== null) return { state: "paid" };
      const snapshot = await deps.orders.getOrderSnapshot(orderId);
      if (!snapshot) return undefined;
      if (snapshot.cancelled) return { state: "cancelled" };
      const attempt = await deps.persistence.findAttempt({ orderId });
      // An attempt for an older version no longer speaks for the order: the buyer may pay the current one.
      if (
        !attempt ||
        attempt.orderId !== orderId ||
        attempt.cancelled ||
        attempt.orderVersion !== snapshot.version
      ) {
        return { state: "pending" };
      }
      if (!LIVE_STATES.has(attempt.state)) return { state: attempt.state };
      // Past its expiry an attempt no longer holds the order, even before a reconciliation marks it: the buyer is told
      // it expired, and a new charge may be issued. A late payment of it still becomes an incident.
      if (attempt.expiresAt.getTime() <= deps.clock.now().getTime()) return { state: "expired" };
      return { state: attempt.state, channel: attempt.channel };
    },
  };
}
