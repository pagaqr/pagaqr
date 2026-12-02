import type { ApplyResult, SettlingDecision } from "../ports/outbound.js";

const recordedIncidents = { not_pending: "late_payment", duplicate_payment: "duplicate_payment" } as const;

/** Translate a proposed settlement into the outcome recorded by persistence. */
export function decisionAfterSettlement(
  decision: SettlingDecision,
  result: ApplyResult,
): SettlingDecision | undefined {
  if (result === "duplicate") return undefined;
  if (decision.kind === "confirm" && (result === "not_pending" || result === "duplicate_payment")) {
    return {
      kind: "incident",
      reason: recordedIncidents[result],
      transactionId: decision.transactionId,
    };
  }
  return decision;
}
