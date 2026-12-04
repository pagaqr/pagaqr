import type { OrderId } from "pagaqr";
import type { Pool } from "pg";

const rights = new Set(["access", "rectification", "cancellation", "opposition", "revocation"]);
const decisions = new Set(["performed", "refused", "deferred"]);
const reasons = new Set([
  "request_verified",
  "contract_necessity",
  "legal_retention",
  "insufficient_evidence",
]);
const SHA256 = /^[a-f0-9]{64}$/;
const validDate = (value: Date) => Number.isFinite(value.getTime());

interface PrivacyRequest {
  readonly caseId: string;
  readonly orderId: OrderId;
  readonly verifiedOwner: string;
  readonly right: string;
  readonly receivedAt: Date;
  readonly respondBy: Date;
}

interface Determination {
  readonly caseId: string;
  readonly decision: string;
  readonly reason: string;
  readonly decidedAt: Date;
  readonly communicatedAt: Date;
  readonly communicationRef: string;
}

// The operator determines the applicable calendar. The store records it without deriving a legal period.
export async function recordPrivacyRequest(pool: Pool, request: PrivacyRequest): Promise<boolean> {
  const { caseId, orderId, verifiedOwner, right, receivedAt, respondBy } = request;
  if (
    !rights.has(right) ||
    !SHA256.test(verifiedOwner) ||
    !validDate(receivedAt) ||
    !(respondBy > receivedAt)
  )
    throw new RangeError("Invalid privacy request");
  const result = await pool.query(
    `INSERT INTO store_privacy_requests (case_id, order_id, right_kind, received_at, respond_by)
    SELECT $1::uuid, orders.order_id, $3::text, $4::timestamptz, $6::timestamptz FROM store_orders AS orders
    WHERE orders.order_id = $2 AND orders.buyer_session_hash = $5
    UNION ALL
    SELECT $1, blocked.order_id, $3, $4, $6 FROM store_privacy_blocks AS blocked
    WHERE blocked.order_id = $2 AND blocked.buyer_session_hash = $5
    ON CONFLICT (case_id) DO NOTHING`,
    [caseId, orderId, right, receivedAt, verifiedOwner, respondBy],
  );
  return result.rowCount === 1;
}

export async function recordPrivacyDetermination(pool: Pool, input: Determination): Promise<boolean> {
  const { caseId, decision, reason, decidedAt, communicatedAt, communicationRef } = input;
  if (
    !decisions.has(decision) ||
    !reasons.has(reason) ||
    !validDate(decidedAt) ||
    !(communicatedAt >= decidedAt)
  )
    throw new RangeError("Invalid determination");
  const result = await pool.query(
    `UPDATE store_privacy_requests SET decision = $2, reason = $3,
      decided_at = $4, communicated_at = $5, communication_ref = $6
     WHERE case_id = $1 AND decision IS NULL AND received_at <= $4`,
    [caseId, decision, reason, decidedAt, communicatedAt, communicationRef],
  );
  return result.rowCount === 1;
}
