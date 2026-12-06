import type { OrderId } from "pagaqr";
import type { Pool } from "pg";

export function assertCalendarDate(value: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) {
    throw new RangeError("Expected a calendar date");
  }
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new RangeError("Expected a calendar date");
  }
}

interface ContractDefault {
  readonly caseId: string;
  readonly orderId: OrderId;
  readonly occurredOn: string;
  readonly reviewedOn: string;
}

/** Records a reviewed default, separate from the order and its payment evidence. */
export async function recordContractDefault(
  pool: Pick<Pool, "query">,
  { caseId, orderId, occurredOn, reviewedOn }: ContractDefault,
): Promise<boolean> {
  assertCalendarDate(occurredOn);
  assertCalendarDate(reviewedOn);
  const result = await pool.query(
    `INSERT INTO store_contract_defaults (case_id, order_id, occurred_on)
     SELECT $1, order_id, $3::date FROM store_orders WHERE order_id = $2
       AND $3::date <= $4::date AND ($3::date + INTERVAL '72 months')::date > $4::date
     ON CONFLICT DO NOTHING`,
    [caseId, orderId, occurredOn, reviewedOn],
  );
  return result.rowCount === 1;
}

export async function purgeContractDefaults(pool: Pick<Pool, "query">, asOf: string): Promise<number> {
  assertCalendarDate(asOf);
  const result = await pool.query(
    `WITH due AS (
       SELECT case_id FROM store_contract_defaults WHERE purge_on <= $1::date
       ORDER BY purge_on, case_id LIMIT 500 FOR UPDATE SKIP LOCKED
     )
     DELETE FROM store_contract_defaults AS reviewed USING due WHERE reviewed.case_id = due.case_id`,
    [asOf],
  );
  return result.rowCount ?? 0;
}
