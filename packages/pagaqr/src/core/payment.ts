// The lifecycle of a payment attempt for one order. The union is closed on
// purpose: every switch over it must handle each state or fail to compile.

export type PaymentState =
  | "pending" // the order snapshot exists and no charge was issued yet
  | "charge_issued" // pey accepted the charge request
  | "charge_uncertain" // the charge request had no reliable answer; no new charge until it expires
  | "paid" // a verified, exact payment confirmed the order exactly once
  | "fulfillment_queued" // the fulfillment order was written in the same transaction as the confirmation
  | "expired"; // the charge expired without a verified payment

/** Exhaustiveness guard for closed unions: reaching it at runtime is a bug. */
export function assertNever(value: never): never {
  throw new Error(`unexpected value: ${String(value)}`);
}
