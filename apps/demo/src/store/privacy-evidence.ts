import { exportOrderEvidence } from "@pagaqr/postgres";
import type { OrderId } from "pagaqr";
import type { Pool } from "pg";

/** The authorized administrative path records the database principal before releasing evidence. */
export async function readPrivateOrderEvidence(pool: Pool, orderId: OrderId) {
  await pool.query("INSERT INTO store_evidence_read_audit DEFAULT VALUES");
  return exportOrderEvidence(pool, orderId, () => true);
}

export async function listOrderSupport(pool: Pool, after: OrderId | null) {
  const result = await pool.query<{ order_id: OrderId; requested_at: Date }>(
    `SELECT order_id, requested_at FROM store_order_support
     WHERE $1::text IS NULL OR (requested_at, order_id) > (
       SELECT requested_at, order_id FROM store_order_support WHERE order_id = $1
     )
     ORDER BY requested_at, order_id LIMIT 50`,
    [after],
  );
  return result.rows;
}
