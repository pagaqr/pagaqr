import type { IncidentReason } from "../core/decision.js";
import type { ApplyResult, LoggerPort, SettlingDecision } from "../ports/outbound.js";

const recordedIncidents = {
  not_pending: "late_payment",
  duplicate_payment: "duplicate_payment",
  stale_order_version: "stale_order_version",
  amount_short: "amount_short",
  amount_excess: "amount_excess",
  unknown_attempt: "unknown_attempt",
} as const;

/** Translate a proposed settlement into the outcome recorded by persistence. */
export function decisionAfterSettlement(
  decision: SettlingDecision,
  result: ApplyResult,
): SettlingDecision | undefined {
  if (result === "duplicate") return undefined;
  if (decision.kind === "confirm" && Object.hasOwn(recordedIncidents, result)) {
    return {
      kind: "incident",
      reason: recordedIncidents[result as keyof typeof recordedIncidents],
      transactionId: decision.transactionId,
    };
  }
  return decision;
}

/** Every incident the SDK records reaches the store's logger, with its reason and nothing more. */
export function announceIncident(logger: LoggerPort, reason: IncidentReason): void {
  logger.event("payment_incident", { reason });
}
