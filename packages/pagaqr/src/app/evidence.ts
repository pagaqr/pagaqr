import type { TransactionEvidence } from "../core/decision.js";
import type { GatewayTransaction } from "../ports/outbound.js";

/**
 * Turns the gateway's transaction into the evidence the core decides on. Without the charge it
 * belongs to, or without the time it was paid, there is no evidence at all: the decision stays
 * pending. A missing paid time is never filled in, because a made-up time would hide a late payment.
 */
export function toEvidence(transaction: GatewayTransaction): TransactionEvidence | undefined {
  const { chargeId, paidAt } = transaction;
  if (chargeId === undefined || paidAt === undefined) return undefined;
  const paidAtMs = paidAt.getTime();
  if (!Number.isFinite(paidAtMs)) return undefined;
  return {
    transactionId: transaction.transactionId,
    status: transaction.status,
    paymentMethod: transaction.paymentMethod,
    payableType: transaction.payableType,
    currency: transaction.currency,
    chargeId,
    paidAtMs,
    amount: transaction.amount,
    base: transaction.base,
    tip: transaction.tip,
    fee: transaction.fee,
    applicationFee: transaction.applicationFee,
    bankAccountId: transaction.bankAccountId,
  };
}
