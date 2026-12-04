import { randomUUID } from "node:crypto";
import { migrate, createPostgresPersistence } from "@pagaqr/postgres";
import { centavosSinValidar } from "pagaqr";
import pg from "pg";
import { expect, test } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";
import * as audit from "../../src/store/privacy-evidence";
import { openOrder } from "../support/order-repository-contract";
import type { OrderId } from "pagaqr";
import type { Pool } from "pg";

type ReadEvidence = (pool: Pool, id: OrderId) => Promise<unknown>;
const readEvidence = Reflect.get(audit, "readPrivateOrderEvidence") as ReadEvidence;

test("audits authorized evidence reads without storing an order identifier or receipt", async () => {
  const db = await isolatedDatabase();
  const role = "unprivileged_" + randomUUID().replaceAll("-", "");
  const password = randomUUID();
  let limited: Pool | undefined;
  let created = false;
  try {
    await migrate(db.pool);
    await migrateStore(db.pool);
    const order = openOrder();
    const repo = createPostgresOrderRepository(db.pool);
    await repo.insert(order);
    const ledger = createPostgresPersistence(db.pool);
    const instant = new Date("2026-12-04T12:00:00Z");
    const reservation = await ledger.reserveCharge({
      snapshot: {
        orderId: order.id,
        version: 1,
        cancelled: false,
        total: centavosSinValidar(order.totalCentavos),
      },
      channel: "qr",
      now: instant,
      expiresAt: new Date(instant.getTime() + 600_000),
    });
    if (!reservation.reserved || !ledger.recordNoticeReceipt)
      throw new Error("Missing reserved test payment");
    const chargeId = "qr-" + randomUUID();
    const bodySha256 = "a".repeat(64);
    const eventId = "msg-" + randomUUID();
    await ledger.recordChargeIssued({ chargeId, attemptId: reservation.attempt.attemptId });
    await ledger.recordNoticeReceipt({
      eventId,
      receivedAt: instant,
      bodySha256,
      chargeId,
      transactionId: null,
    });

    expect(readEvidence).toBeTypeOf("function");
    const before = Date.now();
    const result = await readEvidence(db.pool, order.id);
    expect(result).toMatchObject({
      evidence: { orderId: order.id, receipts: [{ eventId, bodySha256, chargeId, processing: "received" }] },
    });
    const {
      rows: [operator],
    } = await db.pool.query<{ principal: string }>("SELECT current_user AS principal");
    const entries = async () =>
      (
        await db.pool.query<{ operator_role: string; occurred_at: Date; operation: string }>(
          "SELECT * FROM store_evidence_read_audit",
        )
      ).rows;
    const items = await entries();
    expect(items).toEqual([
      {
        operator_role: operator?.principal,
        occurred_at: expect.any(Date) as unknown,
        operation: "export_order_evidence",
      },
    ]);
    expect(items[0]?.occurred_at.getTime()).toBeGreaterThanOrEqual(before - 1_000);
    for (const value of [order.id, chargeId, eventId, bodySha256])
      expect(JSON.stringify(items)).not.toContain(value);

    await db.pool.query(`CREATE ROLE ${role} LOGIN PASSWORD ${pg.escapeLiteral(password)}`);
    created = true;
    await db.pool.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    const url = new URL(db.url);
    url.username = role;
    url.password = password;
    limited = new pg.Pool({ connectionString: url.href });
    await expect(readEvidence(limited, order.id)).rejects.toMatchObject({ code: "42501" });
    expect(await entries()).toEqual(items);
  } finally {
    try {
      await limited?.end();
      if (created) {
        await db.pool.query(`DROP OWNED BY ${role}`);
        await db.pool.query(`DROP ROLE ${role}`);
      }
    } finally {
      await db.dispose();
    }
  }
});
