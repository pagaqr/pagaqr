import type { OrderId } from "pagaqr";
import type { Pool } from "pg";
import { assertCalendarDate } from "./contract-defaults";
import { blockBuyerAccess } from "./privacy-blocks";

interface CancellationBasis {
  readonly orderId: OrderId;
  readonly caseId: string;
  readonly verifiedOwner: string;
  readonly basisRef: string;
  readonly periodFrom: string;
  readonly period: number;
  readonly unit: "days" | "months";
  readonly at: Date;
}

/** The operator supplies the prescription established for the case and its supporting reference. */
export async function applyPrivacyCancellation(pool: Pool, basis: CancellationBasis): Promise<boolean> {
  const { orderId, caseId, verifiedOwner, basisRef, periodFrom, period, unit, at } = basis;
  assertCalendarDate(periodFrom);
  if (!Number.isSafeInteger(period) || period <= 0 || (unit !== "days" && unit !== "months")) {
    throw new RangeError("Invalid prescription period");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ until: Date }>(
      `INSERT INTO store_privacy_cancellation_terms
         (case_id, basis_ref, period_from, period_value, period_unit, blocked_until)
       SELECT case_id, $3, $4::date, $5::int, $6,
         (($4::date + CASE WHEN $6 = 'days' THEN make_interval(days => $5::int)
                          ELSE make_interval(months => $5::int) END)::date::timestamp
         AT TIME ZONE 'America/Mexico_City')
       FROM store_privacy_requests
       WHERE case_id = $1 AND order_id = $2 AND right_kind = 'cancellation'
         AND decision IS NULL AND received_at <= $7
       ON CONFLICT DO NOTHING RETURNING blocked_until AS until`,
      [caseId, orderId, basisRef, periodFrom, period, unit, at],
    );
    const terms = rows[0];
    const applied = terms
      ? await blockBuyerAccess(client, { orderId, caseId, verifiedOwner, at, until: terms.until })
      : false;
    await client.query(applied ? "COMMIT" : "ROLLBACK");
    return applied;
  } catch (cause) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw cause;
  } finally {
    client.release();
  }
}

export async function recordCancellationNotice(
  pool: Pick<Pool, "query">,
  {
    caseId,
    communicationRef,
    at,
  }: { readonly caseId: string; readonly communicationRef: string; readonly at: Date },
): Promise<boolean> {
  const result = await pool.query(
    `UPDATE store_privacy_requests AS request
     SET decision = 'performed', reason = 'request_verified', decided_at = blocks.blocked_at,
       communicated_at = $2, communication_ref = $3
     FROM store_privacy_cancellation_terms AS terms
     JOIN store_privacy_blocks AS blocks USING (case_id)
     WHERE request.case_id = $1 AND request.case_id = terms.case_id AND request.order_id = blocks.order_id
       AND request.right_kind = 'cancellation' AND request.decision IS NULL AND blocks.purged_at <= $2`,
    [caseId, at, communicationRef],
  );
  return result.rowCount === 1;
}
