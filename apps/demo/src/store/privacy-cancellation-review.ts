import { createHmac } from "node:crypto";
import type { Pool } from "pg";

const directOrder = [
  "store_orders",
  "store_privacy_notices",
  "store_privacy_consents",
  "store_privacy_blocks",
  "store_privacy_requests",
  "store_privacy_use_stops",
  "store_privacy_corrections",
  "store_order_support",
  "store_refund_reviews",
  "store_payment_ledger_refs",
  "store_consumer_claims",
  "store_contract_defaults",
  "pagaqr_attempts",
  "pagaqr_confirmations",
  "pagaqr_fulfillments",
  "pagaqr_qr_material",
  "pagaqr_order_timeline",
] as const;

const caseTables = ["store_privacy_cancellation_terms", "store_privacy_cancellation_reviews"] as const;
const noOrderKey = [
  "pagaqr_migrations",
  "store_evidence_read_audit",
  "store_security_reviews",
  "store_security_followups",
];
const related = {
  pagaqr_incidents:
    "attempt_id IN (SELECT attempt_id FROM attempts) OR transaction_id IN (SELECT transaction_id FROM payments)",
  pagaqr_incident_resolutions: "incident_id IN (SELECT incident_id FROM incidents)",
  pagaqr_notice_receipts: "event_id IN (SELECT event_id FROM receipts)",
  pagaqr_events: "event_id IN (SELECT event_id FROM receipts)",
  pagaqr_session_phones: "session_key = $3",
} as const;

type Status = "linked" | "absent" | "no_order_key";
interface DatasetReview {
  readonly dataset: string;
  readonly status: Status;
}

interface CancellationReview {
  readonly caseId: string;
  readonly verifiedOwner: string;
  readonly phoneKeySecret: string;
  readonly at: Date;
}

/** Records only which datasets contain links to the verified request; the case operator decides their disposition. */
export async function reviewCancellation(
  pool: Pool,
  input: CancellationReview,
): Promise<DatasetReview[] | undefined> {
  const { caseId, verifiedOwner, phoneKeySecret, at } = input;
  if (!/^[a-f0-9]{64}$/.test(verifiedOwner) || phoneKeySecret.length < 32 || !Number.isFinite(at.getTime())) {
    throw new RangeError("Invalid cancellation review");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    const {
      rows: [request],
    } = await client.query<{ order_id: string }>(
      `SELECT request.order_id FROM store_privacy_requests AS request
       JOIN store_orders AS orders USING (order_id)
       LEFT JOIN store_privacy_blocks AS blocks USING (order_id)
       WHERE request.case_id = $1 AND request.right_kind = 'cancellation' AND request.received_at <= $3
         AND (orders.buyer_session_hash = $2 OR blocks.buyer_session_hash = $2)`,
      [caseId, verifiedOwner, at],
    );
    if (!request) {
      await client.query("ROLLBACK");
      return undefined;
    }
    const { rows: tables } = await client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name ~ '^(store|pagaqr)_'`,
    );
    const searched = [
      ...directOrder.map((table) => [table, "order_id = $1"] as const),
      ...caseTables.map((table) => [table, "case_id = $2"] as const),
      ...Object.entries(related),
    ];
    const inventory = [...searched.map(([table]) => table), ...noOrderKey].sort();
    if (
      tables
        .map(({ table_name }) => table_name)
        .sort()
        .join("\n") !== inventory.join("\n")
    ) {
      throw new Error("Update the cancellation inventory to match the deployed schema");
    }
    const sessionKey = createHmac("sha256", phoneKeySecret)
      .update("session")
      .update("\0")
      .update(verifiedOwner)
      .digest("hex");
    const clauses = searched.map(
      ([table, condition]) =>
        `SELECT '${table}' AS dataset, CASE WHEN EXISTS (
        SELECT 1 FROM ${table} WHERE ${condition}
      ) THEN 'linked' ELSE 'absent' END AS status`,
    );
    clauses.push(...noOrderKey.map((table) => `SELECT '${table}', 'no_order_key'`));
    const { rows } = await client.query<DatasetReview>(
      `WITH attempts AS (
         SELECT attempt_id, charge_id FROM pagaqr_attempts WHERE order_id = $1
       ), payments AS (
         SELECT transaction_id FROM pagaqr_confirmations WHERE order_id = $1
       ), incidents AS (
         SELECT incident_id, transaction_id FROM pagaqr_incidents
         WHERE attempt_id IN (SELECT attempt_id FROM attempts) OR transaction_id IN (SELECT transaction_id FROM payments)
       ), receipts AS (
         SELECT event_id FROM pagaqr_notice_receipts
         WHERE charge_id IN (SELECT charge_id FROM attempts)
           OR transaction_id IN (SELECT transaction_id FROM payments UNION SELECT transaction_id FROM incidents)
       ) ${clauses.join(" UNION ALL ")} ORDER BY dataset`,
      [request.order_id, caseId, sessionKey],
    );
    await client.query(
      `INSERT INTO store_privacy_cancellation_reviews (case_id, checked_at, datasets)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [caseId, at, JSON.stringify(rows)],
    );
    await client.query("COMMIT");
    return rows;
  } catch (cause) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw cause;
  } finally {
    client.release();
  }
}
