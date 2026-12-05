import { centavos, type Centavos, type OrderId } from "pagaqr";
import type { Pool, PoolClient } from "pg";

export function createRefundReview(connection: Pick<Pool | PoolClient, "query">) {
  async function record(query: string, arguments_: readonly (string | Date)[]): Promise<boolean> {
    const { rows } = await connection.query<{ changed: boolean }>(query, [...arguments_]);
    return rows[0]?.changed === true;
  }
  return {
    request: ({
      caseId,
      orderId,
      at,
      amount,
    }: {
      readonly caseId: string;
      readonly orderId: OrderId;
      readonly at: Date;
      readonly amount: Centavos;
    }) =>
      record("SELECT public.store_request_refund($1, $2, $3, $4) AS changed", [
        caseId,
        orderId,
        at,
        String(amount),
      ]),
    approve: (caseId: string, at: Date) =>
      record("SELECT public.store_approve_refund($1, $2) AS changed", [caseId, at]),
    resolve: (caseId: string, at: Date, outcome: "declined" | "returned", receiptRef: string) =>
      record("SELECT public.store_record_refund_result($1, $2, $3, $4) AS changed", [
        caseId,
        at,
        outcome,
        receiptRef,
      ]),
  };
}

interface LedgerInput {
  readonly orderId: OrderId;
  readonly accountRef: string;
  readonly saleReceiptRef: string;
}

const opaqueRef = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

function ledgerAmount(value: string): Centavos {
  const amount = centavos(Number(value));
  if (!amount.ok || amount.value <= 0) throw new RangeError("Invalid amount in order ledger");
  return amount.value;
}

export async function recordLedgerSource(pool: Pick<Pool, "query">, input: LedgerInput): Promise<boolean> {
  if (!opaqueRef.test(input.accountRef) || !opaqueRef.test(input.saleReceiptRef)) {
    throw new RangeError("The account and the sale receipt need opaque references");
  }
  const result = await pool.query(
    `INSERT INTO store_payment_ledger_refs (order_id, account_ref, sale_receipt_ref)
     SELECT order_id, $2, $3 FROM pagaqr_confirmations WHERE order_id = $1
     ON CONFLICT DO NOTHING RETURNING order_id`,
    [input.orderId, input.accountRef, input.saleReceiptRef],
  );
  return result.rowCount === 1;
}

/** Projects the confirmed payment and the resolved merchant reversal in one database snapshot. */
export async function exportOrderLedger(
  pool: Pick<Pool, "query">,
  orderId: OrderId,
  authorize: (id: OrderId) => boolean | Promise<boolean>,
) {
  if (!(await authorize(orderId))) return undefined;
  const {
    rows: [row],
  } = await pool.query<{
    transaction_id: string;
    confirmed_at: Date;
    amount: string;
    account_ref: string;
    sale_receipt_ref: string;
    reversal: string | null;
    resolved_at: Date | null;
    receipt_ref: string | null;
  }>(
    `
    SELECT payment.transaction_id, payment.confirmed_at, payment.amount::text, refs.account_ref, refs.sale_receipt_ref,
      review.amount::text AS reversal, review.resolved_at, review.receipt_ref
    FROM pagaqr_confirmations AS payment
    JOIN store_payment_ledger_refs AS refs USING (order_id)
    LEFT JOIN store_refund_reviews AS review ON review.order_id = payment.order_id AND review.outcome = 'returned'
    WHERE payment.order_id = $1`,
    [orderId],
  );
  if (!row) return undefined;
  const sale = {
    kind: "sale",
    orderId,
    account: row.account_ref,
    payment: row.transaction_id,
    amount: ledgerAmount(row.amount),
    at: row.confirmed_at,
    source: row.sale_receipt_ref,
  };
  return row.reversal !== null && row.resolved_at !== null && row.receipt_ref !== null
    ? [
        sale,
        {
          ...sale,
          kind: "reversal",
          amount: ledgerAmount(row.reversal),
          at: row.resolved_at,
          source: row.receipt_ref,
        },
      ]
    : [sale];
}
