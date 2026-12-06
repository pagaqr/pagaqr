import { randomUUID } from "node:crypto";
import { migrate } from "@pagaqr/postgres";
import { expect, test } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { ORDER_TERMS_VERSION } from "../../src/order-terms";
import { createConsumerClaims } from "../../src/store/consumer-claims";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";
import { recordLedgerSource } from "../../src/store/refund-review";
import { openOrder } from "../support/order-repository-contract";

test("keeps the accepted offer, complaint, decision and proof for each consumer claim", async () => {
  const db = await isolatedDatabase();
  const client = await db.pool.connect();
  const operator = "claim_operator_" + randomUUID().replaceAll("-", "");
  const at = new Date("2026-12-05T18:00:00Z");
  const later = new Date(at.getTime() + 1_000);
  const requester = createConsumerClaims(client);
  try {
    await migrate(db.pool);
    await migrateStore(db.pool);
    await client.query("CREATE ROLE " + operator);
    try {
      await client.query("GRANT USAGE ON SCHEMA public TO " + operator);
      await client.query("GRANT SELECT ON store_consumer_claims TO " + operator);
      await client.query(
        "GRANT EXECUTE ON FUNCTION store_decide_consumer_claim(uuid,timestamptz,text,bigint), store_resolve_consumer_claim(uuid,timestamptz,uuid) TO " +
          operator,
      );
      for (const kind of ["short_quantity", "product_mismatch", "other_statutory_case"] as const) {
        const draft = openOrder(2);
        const order = {
          ...draft,
          acceptance: {
            termsVersion: ORDER_TERMS_VERSION,
            orderVersion: draft.version,
            totalCentavos: draft.totalCentavos,
            acceptedAt: at.toISOString(),
          },
        };
        await createPostgresOrderRepository(db.pool).insert(order);
        const attemptId = randomUUID();
        await client.query(
          "INSERT INTO pagaqr_attempts (attempt_id, order_id, order_version, amount, channel, state, expires_at) VALUES ($1, $2, $3, $4, 'qr', 'paid', $5)",
          [attemptId, order.id, order.version, order.totalCentavos, later],
        );
        await client.query(
          "INSERT INTO pagaqr_confirmations (order_id, attempt_id, transaction_id, amount, confirmed_at) VALUES ($1, $2, $3, $4, $5)",
          [order.id, attemptId, randomUUID(), order.totalCentavos, at],
        );
        const saleReceiptRef = randomUUID();
        await recordLedgerSource(db.pool, { orderId: order.id, accountRef: randomUUID(), saleReceiptRef });
        const caseId = randomUUID();
        const evidenceRef = randomUUID();
        const basisRef = kind === "other_statutory_case" ? randomUUID() : null;
        const request = {
          caseId,
          orderId: order.id,
          kind,
          evidenceRef,
          basisRef,
          requested: "replacement" as const,
          at,
        };
        if (basisRef) expect(await requester.open({ ...request, basisRef: null })).toBe(false);
        expect(await requester.open(request)).toBe(true);
        expect(await requester.open(request)).toBe(false);
        const minimum = Math.ceil(order.totalCentavos / 5);
        expect(await requester.decide(caseId, later, "replacement", minimum)).toBe(false);
        const resolutionRef = randomUUID();
        await client.query("SET SESSION AUTHORIZATION " + operator);
        try {
          expect(await requester.resolve(caseId, later, resolutionRef)).toBe(false);
          expect(await requester.decide(caseId, later, "replacement", minimum - 1)).toBe(false);
          expect(await requester.decide(caseId, later, "replacement", minimum)).toBe(true);
          expect(await requester.resolve(caseId, later, resolutionRef)).toBe(true);
          expect(await requester.resolve(caseId, later, randomUUID())).toBe(false);
          expect(await requester.read(order.id, caseId, () => false)).toBeUndefined();
          expect(await requester.read(order.id, caseId, () => true)).toMatchObject({
            order_id: order.id,
            kind,
            offer: order.acceptance,
            evidence_ref: evidenceRef,
            basis_ref: basisRef,
            requested: "replacement",
            decision: "replacement",
            bonus_centavos: String(minimum),
            sale_receipt_ref: saleReceiptRef,
            resolution_ref: resolutionRef,
          });
          await expect(client.query("DELETE FROM store_consumer_claims")).rejects.toThrow(
            "permission denied",
          );
        } finally {
          await client.query("RESET SESSION AUTHORIZATION");
        }
      }
    } finally {
      await client.query("DROP OWNED BY " + operator);
      await client.query("DROP ROLE " + operator);
    }
  } finally {
    client.release();
    await db.dispose();
  }
});
