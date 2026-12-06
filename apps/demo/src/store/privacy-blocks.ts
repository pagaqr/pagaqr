import type { OrderId } from "pagaqr";
import type { Pool } from "pg";

interface BlockDecision {
  readonly orderId: OrderId;
  /** Digest verified against the order by an authorized privacy operator. */
  readonly verifiedOwner: string;
  readonly caseId: string;
  readonly at: Date;
  /** End of the applicable liability period, determined by the operator. */
  readonly until: Date;
  readonly basis?: "liability" | "contract" | "legal";
}

const SHA256 = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

/** Applies an approved cancellation of the buyer's session association, leaving payment evidence intact. */
export async function blockBuyerAccess(pool: Pick<Pool, "query">, decision: BlockDecision): Promise<boolean> {
  const { orderId, verifiedOwner, caseId, at, until, basis = "liability" } = decision;
  if (
    !SHA256.test(verifiedOwner) ||
    !UUID.test(caseId) ||
    !Number.isFinite(at.getTime()) ||
    !Number.isFinite(until.getTime()) ||
    until <= at
  ) {
    throw new RangeError("Invalid buyer access block");
  }

  // Both statements commit together. The UPDATE rechecks the owner after any concurrent edit.
  const result = await pool.query(
    `WITH blocked AS (
       UPDATE store_orders SET buyer_session_hash = NULL
       WHERE order_id = $1 AND buyer_session_hash = $2
       RETURNING order_id
     )
     INSERT INTO store_privacy_blocks (order_id, buyer_session_hash, case_id, blocked_at, blocked_until, retention_basis)
     SELECT order_id, $2, $3, $4, $5, $6 FROM blocked`,
    [orderId, verifiedOwner, caseId, at, until, basis],
  );
  return result.rowCount === 1;
}

/** Erases expired private associations in bounded batches. The case and payment history remain. */
export async function purgeBlockedBuyerLinks(pool: Pool, now: Date): Promise<number> {
  if (!Number.isFinite(now.getTime())) throw new RangeError("Invalid purge time");
  const result = await pool.query(
    `WITH due AS (
       SELECT order_id FROM store_privacy_blocks
       WHERE blocked_until <= $1 AND buyer_session_hash IS NOT NULL
         AND (retention_basis = 'liability' OR released_at <= $1)
       ORDER BY blocked_until, order_id LIMIT 500 FOR UPDATE SKIP LOCKED
     )
     UPDATE store_privacy_blocks AS private_case
     SET buyer_session_hash = NULL, purged_at = $1
     FROM due WHERE private_case.order_id = due.order_id`,
    [now],
  );
  return result.rowCount ?? 0;
}

interface PhoneUseDecision {
  readonly orderId: OrderId;
  readonly verifiedOwner: string;
  readonly caseId: string;
  readonly reason: "revocation" | "opposition";
  readonly at: Date;
}

/** Stops the one phone purpose prospectively, without removing the previous evidentiary record. */
export async function stopPhoneUse(pool: Pool, decision: PhoneUseDecision): Promise<boolean> {
  const { orderId, verifiedOwner, caseId, at, reason } = decision;
  if (!SHA256.test(verifiedOwner) || !UUID.test(caseId) || !Number.isFinite(at.getTime()))
    throw new RangeError("Invalid phone use decision");
  const result = await pool.query(
    `WITH stopped AS (
       UPDATE store_orders SET phone_use_ended_at = $4
       WHERE order_id = $1 AND buyer_session_hash = $2 AND phone_use_ended_at IS NULL
       RETURNING order_id
     )
     INSERT INTO store_privacy_use_stops (order_id, case_id, stopped_at, reason)
     SELECT order_id, $3, $4, $5 FROM stopped`,
    [orderId, verifiedOwner, caseId, at, reason],
  );
  return result.rowCount === 1;
}

interface LinkCorrection {
  readonly orderId: OrderId;
  readonly verifiedOwner: string;
  readonly correctedOwner: string;
  readonly caseId: string;
  readonly at: Date;
}

/** Corrects only the authorized operational link. Financial and acceptance records are untouched. */
export async function rectifyBuyerLink(pool: Pool, decision: LinkCorrection): Promise<boolean> {
  const { orderId, verifiedOwner, correctedOwner, caseId, at } = decision;
  if (
    !SHA256.test(verifiedOwner) ||
    !SHA256.test(correctedOwner) ||
    verifiedOwner === correctedOwner ||
    !UUID.test(caseId) ||
    !Number.isFinite(at.getTime())
  )
    throw new RangeError("Invalid buyer link correction");
  const result = await pool.query(
    `WITH corrected AS (
       UPDATE store_orders SET buyer_session_hash = $5
       WHERE order_id = $1 AND buyer_session_hash = $2
       RETURNING order_id
     )
     INSERT INTO store_privacy_corrections (order_id, case_id, corrected_at)
     SELECT order_id, $3, $4 FROM corrected`,
    [orderId, verifiedOwner, caseId, at, correctedOwner],
  );
  return result.rowCount === 1;
}

interface HoldRelease {
  readonly orderId: OrderId;
  readonly caseId: string;
  readonly releaseCaseId: string;
  readonly at: Date;
}

/** Records the operator's release when the retention review is due. */
export async function releaseBuyerHold(pool: Pool, decision: HoldRelease): Promise<boolean> {
  const { orderId, caseId, releaseCaseId, at } = decision;
  if (!UUID.test(caseId) || !UUID.test(releaseCaseId) || !Number.isFinite(at.getTime()))
    throw new RangeError("Invalid buyer hold release");
  const result = await pool.query(
    `UPDATE store_privacy_blocks SET released_at = $4, release_case_id = $3, released_by = current_user
     WHERE order_id = $1 AND case_id = $2 AND retention_basis <> 'liability'
       AND blocked_until <= $4 AND released_at IS NULL AND buyer_session_hash IS NOT NULL`,
    [orderId, caseId, releaseCaseId, at],
  );
  return result.rowCount === 1;
}
