import { createPostgresPersistence, migrate } from "@pagaqr/postgres";
import { centavosSinValidar } from "pagaqr";
import { expect, test } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import {
  createPostgresOrderRepository,
  migrateStore,
  readPostgresOrderSnapshot,
} from "../../src/store/postgres-orders";
import { buyerSessionHash, newBuyerSession } from "../../src/store/buyer-session";
import * as privacy from "../../src/store/privacy-blocks";
import { openOrder } from "../support/order-repository-contract";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { OrderId } from "pagaqr";

type Block = (
  pool: Pool,
  input: {
    orderId: OrderId;
    verifiedOwner: string;
    caseId: string;
    at: Date;
    until: Date;
  },
) => Promise<boolean>;
type Purge = (pool: Pool, now: Date) => Promise<number>;
const block = Reflect.get(privacy, "blockBuyerAccess") as Block;
const purge = Reflect.get(privacy, "purgeBlockedBuyerLinks") as Purge;

test("blocks only the verified buyer and purges the link without removing paid evidence", async () => {
  const db = await isolatedDatabase();
  try {
    await migrate(db.pool);
    await migrateStore(db.pool);
    const at = new Date("2026-12-04T12:00:00Z");
    const until = new Date("2027-12-04T12:00:00Z");
    const order = openOrder();
    const owner = buyerSessionHash(newBuyerSession());
    const other = buyerSessionHash(newBuyerSession());
    const repo = createPostgresOrderRepository(db.pool);
    await repo.insert(order, owner);
    const payments = createPostgresPersistence(db.pool, { readOrderSnapshot: readPostgresOrderSnapshot });
    const reservation = await payments.reserveCharge({
      snapshot: {
        orderId: order.id,
        total: centavosSinValidar(order.totalCentavos),
        version: 1,
        cancelled: false,
      },
      channel: "qr",
      now: at,
      expiresAt: new Date(at.getTime() + 60_000),
    });
    if (!reservation.reserved) throw new Error("Could not reserve fixture charge");
    const attemptId = reservation.attempt.attemptId;
    await payments.recordChargeIssued({ attemptId, chargeId: "qr-privacy-fixture" });
    const confirmed = await payments.applyReconciliation({
      attemptId,
      decidedAt: at,
      decision: {
        kind: "confirm",
        transactionId: "tx-privacy-fixture",
        amount: centavosSinValidar(order.totalCentavos),
      },
    });
    expect(confirmed).toBe("confirmed");
    expect(block).toBeTypeOf("function");
    const input = { orderId: order.id, caseId: randomUUID(), verifiedOwner: owner, at, until };

    expect(await block(db.pool, { ...input, verifiedOwner: other })).toBe(false);
    expect(await repo.ownerOf(order.id)).toBe(owner);
    expect(await block(db.pool, input)).toBe(true);
    expect(await block(db.pool, input)).toBe(false);
    expect(await repo.ownerOf(order.id)).toBeUndefined();
    const blocked = async () =>
      (
        await db.pool.query(
          "SELECT case_id, buyer_session_hash, blocked_at, blocked_until, purged_at FROM store_privacy_blocks WHERE order_id = $1",
          [order.id],
        )
      ).rows;
    expect(await blocked()).toEqual([
      {
        case_id: input.caseId,
        buyer_session_hash: owner,
        blocked_at: at,
        blocked_until: until,
        purged_at: null,
      },
    ]);
    expect(await purge(db.pool, new Date(until.getTime() - 1))).toBe(0);
    expect((await blocked())[0]?.buyer_session_hash).toBe(owner);
    expect(await purge(db.pool, until)).toBe(1);
    expect(await purge(db.pool, until)).toBe(0);
    expect(await blocked()).toEqual([
      {
        case_id: input.caseId,
        buyer_session_hash: null,
        blocked_at: at,
        blocked_until: until,
        purged_at: until,
      },
    ]);
    expect(await repo.ownerOf(order.id)).toBeUndefined();
    expect(await repo.get(order.id)).toEqual(order);
    expect(await payments.confirmedTransactionId(order.id)).toBe("tx-privacy-fixture");
  } finally {
    await db.dispose();
  }
});

test("denies the application role access to the private buyer block", async () => {
  const db = await isolatedDatabase();
  const client = await db.pool.connect();
  const role = "privacy_app_" + randomUUID().replaceAll("-", "");
  let created = false;
  try {
    await migrateStore(db.pool);
    await client.query(`CREATE ROLE ${role}`);
    created = true;
    await client.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    await client.query(`GRANT SELECT ON store_orders TO ${role}`);
    await client.query(`SET ROLE ${role}`);
    await expect(client.query("SELECT order_id FROM store_orders")).resolves.toMatchObject({ rows: [] });
    await expect(client.query("SELECT buyer_session_hash FROM store_privacy_blocks")).rejects.toMatchObject({
      code: "42501",
    });
  } finally {
    await client.query("RESET ROLE");
    if (created) {
      await client.query(`DROP OWNED BY ${role}`);
      await client.query(`DROP ROLE ${role}`);
    }
    client.release();
    await db.dispose();
  }
});
