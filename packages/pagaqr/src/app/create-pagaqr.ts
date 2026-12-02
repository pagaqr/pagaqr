import type { PagaqrConfig } from "../core/config.js";
import type { StoreAccount } from "../core/decision.js";
import type { PagaqrInboundPort } from "../ports/inbound.js";
import type {
  ClockPort,
  LoggerPort,
  NoticeVerifierPort,
  OrderSnapshotPort,
  PaymentGatewayPort,
  PersistencePort,
} from "../ports/outbound.js";
import { createNoticeHandler } from "./notice-handler.js";

/** A cap of `max` events per fixed window of `windowMs`. */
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

export interface CreatePagaqrDeps {
  readonly config: PagaqrConfig;
  readonly verifyNotice: NoticeVerifierPort;
  readonly gateway: PaymentGatewayPort;
  readonly persistence: PersistencePort;
  readonly orders: OrderSnapshotPort;
  readonly store: StoreAccount;
  readonly clock: ClockPort;
  readonly logger: LoggerPort;
  /** The store's secret for the keyed hash of a phone number; at least 32 bytes. */
  readonly phoneKeySecret: string;
  readonly limits?: {
    readonly push?: RateLimit;
    readonly store?: RateLimit;
    readonly chargesEnabled?: boolean;
  };
}

const MIN_SECRET_BYTES = 32;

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
export function createPagaqr(deps: CreatePagaqrDeps): PagaqrInboundPort {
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

  return {
    startCharge: () => Promise.reject(new Error("startCharge is not wired yet")),
    handlePaymentNotice: (input) => handleNotice(input),
    reconcile: () => Promise.reject(new Error("reconcile is not wired yet")),
    /** Read from storage only: a status page never reaches the gateway. */
    async getOrderStatus(orderId) {
      const confirmed = await deps.persistence.confirmedTransactionId(orderId);
      if (confirmed !== null) return { state: "paid" };
      const attempt = await deps.persistence.findAttempt({ orderId });
      return attempt ? { state: attempt.state } : undefined;
    },
  };
}
