import type { Pool } from "pg";

interface Observation {
  readonly caseId: string;
  readonly signal: unknown;
  readonly at: Date;
}

const decisions = new Map([
  ["notice_receipt_conflict", { status: "open", reason: "receipt_integrity", queue: "payment_operations" }],
  ["notice_pending", { status: "review", reason: "awaiting_payment_evidence", queue: null }],
]);

const copyAdvice = new Map([
  ["receipt_fingerprint", "verify_receipt_with_store"],
  ["buyer_session_link", "review_buyer_access"],
]);

/** Saves the review from the operator's restricted channel, without storing the source record. */
export async function recordSecurityReview(pool: Pool, input: Observation) {
  const { signal, caseId, at } = input;
  if (!signal || typeof signal !== "object" || !("event" in signal) || signal.event !== "security_alert")
    throw new RangeError("Invalid security signal");
  const name = "signal" in signal ? signal.signal : undefined;
  const scope =
    name === "evidence_copy_exercise" && "scope" in signal && typeof signal.scope === "string"
      ? signal.scope
      : undefined;
  const advice = scope === undefined ? undefined : copyAdvice.get(scope);
  const decision = advice
    ? { status: "open", reason: "unauthorized_evidence_copy", queue: "privacy_operations" }
    : typeof name === "string"
      ? decisions.get(name)
      : undefined;
  if (!decision || !Number.isFinite(at.getTime())) throw new RangeError("Invalid security signal");

  const result = await pool.query(
    `INSERT INTO store_security_reviews (case_id, signal, status, reason, assigned_queue, reviewed_at, impact_scope, buyer_advice)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (case_id) DO NOTHING`,
    [caseId, name, decision.status, decision.reason, decision.queue, at, scope ?? null, advice ?? null],
  );
  return result.rowCount === 1;
}

/** Records a checked permission outcome for a previously classified local exercise. */
export async function recordCopyExerciseFollowup(
  pool: Pool,
  input: { readonly caseId: string; readonly verifiedAt: Date },
) {
  const { caseId, verifiedAt } = input;
  if (!Number.isFinite(verifiedAt.getTime())) throw new RangeError("Invalid permission check time");
  const result = await pool.query(
    `INSERT INTO store_security_followups (case_id, corrective_action, verification, verified_at)
     SELECT case_id, 'restrict_evidence_read', 'unauthorized_read_denied', $2
     FROM store_security_reviews
     WHERE case_id = $1 AND signal = 'evidence_copy_exercise' AND reviewed_at <= $2
     ON CONFLICT (case_id) DO NOTHING`,
    [caseId, verifiedAt],
  );
  return result.rowCount === 1;
}
