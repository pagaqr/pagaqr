import type { Centavos } from "./money.js";

// What the pure core decides about one payment notice or reconciliation input.
// A discrepancy never rejects money that already arrived: it becomes an
// incident with its reason, and the order is not confirmed.

export type IncidentReason =
  | "amount_short" // base is lower than the order total
  | "amount_excess" // base is higher than the order total
  | "unexpected_fee_or_tip" // tip or fee is not zero
  | "inconsistent_breakdown" // amount is not base + tip + fee
  | "notice_and_query_mismatch" // the signed notice and the authenticated query disagree
  | "duplicate_payment" // a second genuine payment for an order already confirmed
  | "late_payment" // a payment for an expired or cancelled attempt
  | "unknown_attempt" // a payment that matches no reserved attempt
  | "account_mismatch"; // the destination account is not the store's account

export type PendingReason =
  | "transaction_not_paid" // pey does not report the transaction as PAID yet
  | "awaiting_verifiable_evidence"; // reconciliation found no positive match yet

export type PaymentDecision =
  | { readonly kind: "confirm"; readonly transactionId: string; readonly amount: Centavos }
  | { readonly kind: "incident"; readonly reason: IncidentReason; readonly transactionId?: string }
  | { readonly kind: "pending"; readonly reason: PendingReason };
