import { type Centavos, parseCentavosLiteral } from "./money.js";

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
  | "account_mismatch" // the destination account is not the store's account
  | "unexpected_transaction_kind" // not a CoDi payment in MXN of the channel's payable type
  | "stale_order_version" // the attempt belongs to an older version of the order
  | "inexact_amount" // an amount literal is not an exact, safe number of cents
  | "breakdown_missing" // the query has no base amount, so amount cannot stand in for it
  | "invalid_order_total"; // the store's total is not a safe whole number of cents

export type PendingReason =
  | "transaction_not_paid" // pey does not report the transaction as PAID yet
  | "awaiting_verifiable_evidence"; // reconciliation found no positive match yet

/** Something an administrator should see that does not block the order. */
export type DecisionAlert = "application_fee_charged";

export type PaymentChannel = "qr" | "push";

// The inputs of the decision are plain values the shell assembles from its ports. The core
// cannot import the ports, so it declares here exactly what it needs and nothing more.

/** The reserved attempt the payment must match. Times are epoch milliseconds: the core has no clock. */
export interface AttemptView {
  readonly chargeId: string;
  readonly orderVersion: number;
  readonly channel: PaymentChannel;
  readonly expiresAtMs: number;
  readonly cancelled: boolean;
}

/** The store's order as the server knows it, never as the browser reports it. */
export interface OrderView {
  readonly total: Centavos;
  readonly version: number;
  /** The transaction that already confirmed this order, if any. */
  readonly confirmedTransactionId?: string | null | undefined;
}

/** A payment notice whose signature the HTTP adapter already verified over the raw body. */
export interface VerifiedNotice {
  readonly transactionId: string;
  readonly chargeId: string;
  readonly bankAccountId: string;
  readonly apiKeyId: string;
  /** The literal of the JSON number, exactly as it appears in the raw body. */
  readonly amount: string;
}

/** The transaction as the gateway's authenticated query reports it. Amounts are JSON literals. */
export interface TransactionEvidence {
  readonly transactionId: string;
  readonly status: string;
  readonly paymentMethod: string;
  readonly payableType: string;
  readonly currency: string;
  readonly chargeId: string;
  /** Present when the evidence comes from the query by bank account. */
  readonly bankAccountId?: string | undefined;
  readonly paidAtMs: number;
  readonly amount: string;
  readonly base?: string | undefined;
  readonly tip?: string | undefined;
  readonly fee?: string | undefined;
  readonly applicationFee?: string | undefined;
}

export interface StoreAccount {
  readonly bankAccountId: string;
  readonly apiKeyId: string;
}

/** What the gateway adapter tells the core about its own vocabulary. */
export interface DecisionProfile {
  readonly payableTypeByChannel: Readonly<Record<PaymentChannel, string>>;
}

export interface DecisionInput {
  readonly attempt?: AttemptView | undefined;
  readonly order: OrderView;
  readonly notice?: VerifiedNotice | undefined;
  readonly transaction?: TransactionEvidence | undefined;
  readonly store: StoreAccount;
}

export type PaymentDecision =
  | {
      readonly kind: "confirm";
      readonly transactionId: string;
      readonly amount: Centavos;
      readonly alerts: readonly DecisionAlert[];
    }
  | { readonly kind: "incident"; readonly reason: IncidentReason; readonly transactionId?: string }
  | { readonly kind: "pending"; readonly reason: PendingReason };

/** Everything a rule sees once the gateway reports a paid transaction. */
interface PaidContext extends DecisionInput {
  readonly transaction: TransactionEvidence;
}

/** A rule either decides or lets the next one look. The first one that decides wins. */
type Rule = (context: PaidContext, profile: DecisionProfile) => PaymentDecision | undefined;

const incident = (reason: IncidentReason, context: PaidContext): PaymentDecision => ({
  kind: "incident",
  reason,
  transactionId: context.transaction.transactionId,
});

/**
 * The incident rules, in the order that decides which reason is reported when several fail:
 * correspondence first, then the kind of transaction, duplicates, the order version, lateness,
 * and the amounts last.
 */
export const DECISION_RULES: readonly Rule[] = [
  // The payment belongs to the reserved attempt: same charge in the query and in the signed notice.
  (context) => {
    const { attempt, notice, transaction } = context;
    // Identifiers missing on both sides are never a match: each one must be present and equal.
    const matches =
      attempt !== undefined &&
      isId(attempt.chargeId) &&
      isId(transaction.transactionId) &&
      transaction.chargeId === attempt.chargeId &&
      (notice === undefined ||
        (notice.chargeId === attempt.chargeId && notice.transactionId === transaction.transactionId));
    return matches ? undefined : incident("unknown_attempt", context);
  },
  // The money went to the store's account: the signed notice names the account and the key; without
  // a notice, only the authenticated query by bank account can prove it, and nothing else will do.
  (context) => {
    const { notice, store, transaction } = context;
    if (notice !== undefined) {
      const ours = notice.bankAccountId === store.bankAccountId && notice.apiKeyId === store.apiKeyId;
      return ours ? undefined : incident("account_mismatch", context);
    }
    if (transaction.bankAccountId === undefined)
      return { kind: "pending", reason: "awaiting_verifiable_evidence" };
    return transaction.bankAccountId === store.bankAccountId
      ? undefined
      : incident("account_mismatch", context);
  },
  // Only a CoDi payment in pesos, of the payable type the gateway uses for this channel.
  (context, profile) => {
    const { attempt, transaction } = context;
    const expectedType = attempt === undefined ? undefined : profile.payableTypeByChannel[attempt.channel];
    const kindOk =
      transaction.paymentMethod === "CODI" &&
      transaction.currency === "MXN" &&
      isId(expectedType) &&
      transaction.payableType === expectedType;
    return kindOk ? undefined : incident("unexpected_transaction_kind", context);
  },
  // One confirmation per order: another genuine payment is a duplicate. A redelivery of the
  // transaction that already confirmed it decides confirm again; the database keeps it to one.
  (context) => {
    const confirmedBy = context.order.confirmedTransactionId;
    const duplicate = isId(confirmedBy) && confirmedBy !== context.transaction.transactionId;
    return duplicate ? incident("duplicate_payment", context) : undefined;
  },
  // The attempt was made for this version of the order: paying an older cart is an incident.
  (context) =>
    context.attempt?.orderVersion === context.order.version
      ? undefined
      : incident("stale_order_version", context),
  // Paid after the attempt expired, or on a cancelled attempt: never discarded, never confirmed.
  (context) => {
    const { attempt, transaction } = context;
    // An expiry that is not a finite instant fails closed: the attempt counts as expired.
    const late =
      attempt === undefined ||
      attempt.cancelled ||
      !Number.isFinite(attempt.expiresAtMs) ||
      transaction.paidAtMs > attempt.expiresAtMs;
    return late ? incident("late_payment", context) : undefined;
  },
  // Every amount literal is an exact number of cents, checked before any conversion.
  (context) => {
    const { notice, transaction } = context;
    const literals = [
      transaction.amount,
      transaction.base,
      transaction.tip,
      transaction.fee,
      transaction.applicationFee,
      notice?.amount,
    ];
    const inexact = literals.some((literal) => literal !== undefined && !parseCentavosLiteral(literal).ok);
    return inexact ? incident("inexact_amount", context) : undefined;
  },
  // Without base there is no price to compare: amount never stands in for it.
  (context) => (context.transaction.base === undefined ? incident("breakdown_missing", context) : undefined),
  // The signed notice and the authenticated query agree on the amount (compared as values, not text).
  (context) => {
    const { notice, transaction } = context;
    const mismatch = notice !== undefined && cents(notice.amount) !== cents(transaction.amount);
    return mismatch ? incident("notice_and_query_mismatch", context) : undefined;
  },
  // The breakdown adds up: amount = base + tip + fee, in exact cents.
  (context) => {
    const { amount, base, tip, fee } = context.transaction;
    return cents(amount) === cents(base) + cents(tip) + cents(fee)
      ? undefined
      : incident("inconsistent_breakdown", context);
  },
  // The order total itself must be a safe whole number of cents, or nothing can be compared to it.
  (context) => {
    const total: number = context.order.total;
    return Number.isSafeInteger(total) && total >= 0 ? undefined : incident("invalid_order_total", context);
  },
  // The price paid is the order total: base, not amount, so a fee or a tip cannot cover a short base.
  (context) => {
    const paid = cents(context.transaction.base);
    const total = context.order.total;
    if (paid < total) return incident("amount_short", context);
    if (paid > total) return incident("amount_excess", context);
    return undefined;
  },
  // CoDi charges the payer nothing: a tip or a fee on top of the price is an incident.
  (context) =>
    cents(context.transaction.tip) === 0 && cents(context.transaction.fee) === 0
      ? undefined
      : incident("unexpected_fee_or_tip", context),
];

/** A present, non-empty identifier: two missing identifiers must never compare as equal. */
function isId(value: unknown): value is string {
  return typeof value === "string" && value !== "";
}

/** The value of a literal the rules above already validated; an absent breakdown field is zero. */
function cents(literal: string | undefined): number {
  if (literal === undefined) return 0;
  const parsed = parseCentavosLiteral(literal);
  return parsed.ok ? parsed.value : Number.NaN;
}

/**
 * Decides whether a payment confirms an order. It never rejects money: a discrepancy is an
 * incident with its reason, and missing evidence keeps the order pending.
 */
export function decidePayment(input: DecisionInput, profile: DecisionProfile): PaymentDecision {
  const transaction = input.transaction;
  if (transaction === undefined) return { kind: "pending", reason: "awaiting_verifiable_evidence" };
  if (transaction.status !== "PAID") return { kind: "pending", reason: "transaction_not_paid" };
  // Without a finite payment time, lateness cannot be judged: the evidence is incomplete.
  if (!Number.isFinite(transaction.paidAtMs))
    return { kind: "pending", reason: "awaiting_verifiable_evidence" };
  const context: PaidContext = { ...input, transaction };
  for (const rule of DECISION_RULES) {
    const decision = rule(context, profile);
    if (decision !== undefined) return decision;
  }
  const amount = parseCentavosLiteral(transaction.amount);
  if (!amount.ok) return incident("inexact_amount", context); // unreachable: a rule above checked it
  // A fee pey withholds from the store does not touch what the payer paid: it is an alert, not a block.
  const alerts: DecisionAlert[] = cents(transaction.applicationFee) > 0 ? ["application_fee_charged"] : [];
  return { kind: "confirm", transactionId: transaction.transactionId, amount: amount.value, alerts };
}
