import type { Pool, PoolClient } from "pg";
import type { OrderId } from "pagaqr";
import type { Order } from "./orders";

type ClaimKind = "short_quantity" | "product_mismatch" | "other_statutory_case";
type Remedy = "replacement" | "refund";

interface ClaimRequest {
  readonly caseId: string;
  readonly orderId: OrderId;
  readonly kind: ClaimKind;
  readonly requested: Remedy;
  readonly evidenceRef: string;
  readonly basisRef: string | null;
  readonly at: Date;
}

interface ClaimRecord {
  readonly order_id: OrderId;
  readonly kind: ClaimKind;
  readonly requested: Remedy;
  readonly offer: NonNullable<Order["acceptance"]>;
  readonly offer_lines: Order["lines"];
  readonly paid_centavos: string;
  readonly sale_receipt_ref: string;
  readonly evidence_ref: string;
  readonly basis_ref: string | null;
  readonly requested_at: Date;
  readonly decision: Remedy | "declined" | null;
  readonly decided_at: Date | null;
  readonly bonus_centavos: string | null;
  readonly resolved_at: Date | null;
  readonly resolution_ref: string | null;
}

/** Operator-only workflow. Sessions carry the Postgres identity and grants for each action. */
export function createConsumerClaims(connection: Pick<Pool | PoolClient, "query">) {
  async function record(sql: string, values: readonly (string | Date | null)[]): Promise<boolean> {
    const { rows } = await connection.query<{ changed: boolean }>(sql, [...values]);
    return rows[0]?.changed === true;
  }
  return {
    open: ({ caseId, orderId, kind, requested, evidenceRef, basisRef, at }: ClaimRequest) =>
      record("SELECT public.store_open_consumer_claim($1, $2, $3, $4, $5, $6, $7) AS changed", [
        caseId,
        orderId,
        kind,
        requested,
        evidenceRef,
        basisRef,
        at,
      ]),
    decide: (caseId: string, at: Date, decision: Remedy | "declined", bonusCentavos: number) =>
      Number.isSafeInteger(bonusCentavos) && bonusCentavos >= 0
        ? record("SELECT public.store_decide_consumer_claim($1, $2, $3, $4) AS changed", [
            caseId,
            at,
            decision,
            String(bonusCentavos),
          ])
        : Promise.resolve(false),
    resolve: (caseId: string, at: Date, resolutionRef: string) =>
      record("SELECT public.store_resolve_consumer_claim($1, $2, $3) AS changed", [
        caseId,
        at,
        resolutionRef,
      ]),
    async read(orderId: OrderId, caseId: string, authorize: (id: OrderId) => boolean | Promise<boolean>) {
      if (!(await authorize(orderId))) return undefined;
      const { rows } = await connection.query<ClaimRecord>(
        `SELECT order_id, kind, requested, offer, offer_lines, paid_centavos::text, sale_receipt_ref,
          evidence_ref, basis_ref, requested_at, decision, decided_at, bonus_centavos::text, resolved_at,
          resolution_ref FROM public.store_consumer_claims WHERE order_id = $1 AND case_id = $2`,
        [orderId, caseId],
      );
      return rows[0];
    },
  };
}
