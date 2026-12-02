// The lifecycle of a payment attempt for one order. The union is closed on
// purpose: every switch over it must handle each state or fail to compile.

export type PaymentState =
  | "pending" // the order snapshot exists and no charge was issued yet
  | "charge_issued" // pey accepted the charge request
  | "charge_uncertain" // the charge request had no reliable answer; no new charge until it expires
  | "paid" // a verified, exact payment confirmed the order exactly once
  | "fulfillment_queued" // the fulfillment order was written in the same transaction as the confirmation
  | "expired" // the charge expired without a verified payment
  | "cancelled"; // the order changed or was cancelled before a payment confirmed it

export type TransitionError = "not_allowed" | "backwards" | "terminal" | "no_change";
export type TransitionResult =
  | { readonly ok: true; readonly value: PaymentState }
  | { readonly ok: false; readonly reason: TransitionError };

// Every transition the lifecycle admits. Anything else is refused with its reason.
const NEXT: Readonly<Record<PaymentState, readonly PaymentState[]>> = {
  pending: ["charge_issued", "charge_uncertain", "expired", "cancelled"],
  charge_uncertain: ["charge_issued", "paid", "expired", "cancelled"],
  charge_issued: ["paid", "expired", "cancelled"],
  paid: ["fulfillment_queued"],
  fulfillment_queued: [],
  expired: [],
  cancelled: [],
};

// How far along the lifecycle each state is. An uncertain charge can still turn out issued,
// so "charge_issued" ranks after "charge_uncertain". The three terminal states end it.
const RANK: Readonly<Record<PaymentState, number>> = {
  pending: 0,
  charge_uncertain: 1,
  charge_issued: 2,
  paid: 3,
  fulfillment_queued: 4,
  expired: 4,
  cancelled: 4,
};

/** Moves a payment attempt from one state to the next, refusing any transition the lifecycle does not admit. */
export function nextPaymentState(from: PaymentState, to: PaymentState): TransitionResult {
  if (NEXT[from].length === 0) return { ok: false, reason: "terminal" };
  if (from === to) return { ok: false, reason: "no_change" };
  if (NEXT[from].includes(to)) return { ok: true, value: to };
  if (RANK[to] < RANK[from]) return { ok: false, reason: "backwards" };
  return { ok: false, reason: "not_allowed" };
}

/** Exhaustiveness guard for closed unions: reaching it at runtime is a bug. */
export function assertNever(value: never): never {
  throw new Error(`unexpected value: ${String(value)}`);
}
