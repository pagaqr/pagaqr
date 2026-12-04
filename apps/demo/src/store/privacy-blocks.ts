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
}

const SHA256 = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

/** Applies an approved cancellation of the buyer's session association, leaving payment evidence intact. */
export async function blockBuyerAccess(pool: Pool, decision: BlockDecision): Promise<boolean> {
  const { orderId, verifiedOwner, caseId, at, until } = decision;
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
     INSERT INTO store_privacy_blocks (order_id, buyer_session_hash, case_id, blocked_at, blocked_until)
     SELECT order_id, $2, $3, $4, $5 FROM blocked`,
    [orderId, verifiedOwner, caseId, at, until],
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
       ORDER BY blocked_until, order_id LIMIT 500 FOR UPDATE SKIP LOCKED
     )
     UPDATE store_privacy_blocks AS private_case
     SET buyer_session_hash = NULL, purged_at = $1
     FROM due WHERE private_case.order_id = due.order_id`,
    [now],
  );
  return result.rowCount ?? 0;
}
