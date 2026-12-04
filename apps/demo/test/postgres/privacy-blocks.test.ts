import {
  createPostgresPersistence,
  createPostgresPhoneCounter,
  migrate,
  purgeExpiredPhoneData,
} from "@pagaqr/postgres";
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

const block = privacy.blockBuyerAccess;
const purge = privacy.purgeBlockedBuyerLinks;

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
        alerts: [],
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
        await db.pool.query<{
          case_id: string;
          buyer_session_hash: string | null;
          blocked_at: Date;
          blocked_until: Date;
          purged_at: Date | null;
        }>(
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

test("rectifies only the verified buyer link while preserving the earlier payment evidence", async () => {
  const db = await isolatedDatabase();
  try {
    await migrate(db.pool);
    await migrateStore(db.pool);
    const order = openOrder();
    const oldSession = newBuyerSession();
    const correctedSession = newBuyerSession();
    const before = buyerSessionHash(oldSession);
    const after = buyerSessionHash(correctedSession);
    const repo = createPostgresOrderRepository(db.pool);
    await repo.insert(order, before);
    const at = new Date("2026-12-04T12:00:00Z");
    const ledger = createPostgresPersistence(db.pool);
    const reservation = await ledger.reserveCharge({
      snapshot: {
        orderId: order.id,
        total: centavosSinValidar(order.totalCentavos),
        cancelled: false,
        version: 1,
      },
      channel: "qr",
      now: at,
      expiresAt: new Date(at.getTime() + 60_000),
    });
    if (!reservation.reserved) throw new Error("Missing fixture payment");
    const attemptId = reservation.attempt.attemptId;
    await ledger.recordChargeIssued({ attemptId, chargeId: "qr-correction" });
    await ledger.applyReconciliation({
      attemptId,
      decidedAt: at,
      decision: {
        kind: "confirm",
        transactionId: "tx-correction",
        amount: centavosSinValidar(order.totalCentavos),
        alerts: [],
      },
    });
    const snapshot = await ledger.getOrderTimeline(order.id);
    expect(snapshot.length).toBeGreaterThan(1);

    const correct = privacy.rectifyBuyerLink;
    expect(correct).toBeTypeOf("function");
    const entry = {
      orderId: order.id,
      caseId: randomUUID(),
      verifiedOwner: before,
      correctedOwner: after,
      at,
    };
    await expect(correct(db.pool, { ...entry, correctedOwner: "" })).rejects.toThrow(
      "Invalid buyer link correction",
    );
    expect(await correct(db.pool, { ...entry, verifiedOwner: "0".repeat(64) })).toBe(false);
    expect(await repo.ownerOf(order.id)).toBe(before);
    expect(await correct(db.pool, entry)).toBe(true);
    expect(await repo.ownerOf(order.id)).toBe(after);
    expect(await correct(db.pool, entry)).toBe(false);
    expect(await repo.get(order.id)).toEqual(order);
    expect(await ledger.confirmedTransactionId(order.id)).toBe("tx-correction");
    expect(await ledger.getOrderTimeline(order.id)).toEqual(snapshot);
    expect(
      (await db.pool.query("SELECT order_id, case_id, corrected_at FROM store_privacy_corrections")).rows,
    ).toEqual([{ order_id: order.id, case_id: entry.caseId, corrected_at: at }]);
  } finally {
    await db.dispose();
  }
});

test("reapplies approved privacy blocks and suppression to an isolated restored copy", async () => {
  const original = await isolatedDatabase();
  let restored: Awaited<ReturnType<typeof original.copyForRecovery>>;
  try {
    await migrate(original.pool);
    await migrateStore(original.pool);
    const order = openOrder();
    const session = newBuyerSession();
    const verifiedOwner = buyerSessionHash(session);
    const repository = createPostgresOrderRepository(original.pool);
    await repository.insert(order, verifiedOwner);
    const ledger = createPostgresPersistence(original.pool);
    const at = new Date("2026-12-04T12:00:00Z");
    const until = new Date("2027-12-04T12:00:00Z");
    const reserved = await ledger.reserveCharge({
      snapshot: {
        orderId: order.id,
        version: 1,
        cancelled: false,
        total: centavosSinValidar(order.totalCentavos),
      },
      channel: "push",
      phoneKey: "a".repeat(64),
      now: at,
      expiresAt: new Date(at.getTime() + 60_000),
    });
    if (!reserved.reserved) throw new Error("Missing fixture payment");
    const phones = createPostgresPhoneCounter(original.pool, randomUUID());
    await phones.observe({ sessionId: verifiedOwner, phone: "5510203040", observedAtMs: at.getTime() });
    const { attemptId } = reserved.attempt;
    await ledger.recordChargeIssued({ attemptId, chargeId: "pn-recovered-privacy" });
    await ledger.applyReconciliation({
      attemptId,
      decidedAt: at,
      decision: {
        kind: "confirm",
        transactionId: "tx-recovered-privacy",
        amount: centavosSinValidar(order.totalCentavos),
        alerts: [],
      },
    });
    const preserved = await ledger.getOrderTimeline(order.id);
    const decision = { orderId: order.id, caseId: randomUUID(), verifiedOwner, at, until };
    restored = await original.copyForRecovery(() => true);
    if (!restored) throw new Error("No restored copy");
    const copy = createPostgresOrderRepository(restored.pool);
    expect(await copy.ownerOf(order.id)).toBe(verifiedOwner);
    expect(await block(restored.pool, decision)).toBe(true);
    expect(await copy.ownerOf(order.id)).toBeUndefined();
    expect(await purge(restored.pool, until)).toBe(1);
    const counts = await purgeExpiredPhoneData(restored.pool, { now: until, windowMs: 600_000 });
    expect(counts.attempts).toBe(1);
    expect(counts.sessions).toBe(1);
    expect((await restored.pool.query("SELECT session_key FROM pagaqr_session_phones")).rows).toEqual([]);
    expect(
      (await restored.pool.query("SELECT phone_key FROM pagaqr_attempts WHERE order_id = $1", [order.id]))
        .rows,
    ).toEqual([{ phone_key: null }]);
    const recoveredLedger = createPostgresPersistence(restored.pool);
    expect(await recoveredLedger.confirmedTransactionId(order.id)).toBe("tx-recovered-privacy");
    expect(await recoveredLedger.getOrderTimeline(order.id)).toEqual(preserved);
    expect(await copy.ownerOf(order.id)).toBeUndefined();
  } finally {
    try {
      await restored?.dispose();
    } finally {
      await original.dispose();
    }
  }
});

test("keeps only the restricted association under an active contract or legal hold", async () => {
  const db = await isolatedDatabase();
  try {
    await migrate(db.pool);
    await migrateStore(db.pool);
    const repo = createPostgresOrderRepository(db.pool);
    const order = openOrder();
    const verifiedOwner = buyerSessionHash(newBuyerSession());
    const at = new Date("2026-12-04T12:00:00Z");
    const until = new Date("2027-12-04T12:00:00Z");
    const release = privacy.releaseBuyerHold;
    for (const basis of ["contract", "legal"] as const) {
      const held = { ...order, id: openOrder().id };
      const caseId = randomUUID();
      await repo.insert(held, verifiedOwner);
      const ledger = createPostgresPersistence(db.pool);
      const reserved = await ledger.reserveCharge({
        snapshot: {
          orderId: held.id,
          version: held.version,
          total: centavosSinValidar(held.totalCentavos),
          cancelled: false,
        },
        channel: "qr",
        now: at,
        expiresAt: new Date(at.getTime() + 60_000),
      });
      if (!reserved.reserved) throw new Error("Expected a fixture reservation");
      const attemptId = reserved.attempt.attemptId;
      await ledger.recordChargeIssued({ attemptId, chargeId: "qr-hold-" + basis });
      await ledger.applyReconciliation({
        attemptId,
        decidedAt: at,
        decision: {
          kind: "confirm",
          transactionId: "tx-hold-" + basis,
          amount: centavosSinValidar(held.totalCentavos),
          alerts: [],
        },
      });
      const paidEvidence = () =>
        db.pool.query(
          "SELECT c.transaction_id, c.amount, c.confirmed_at, f.created_at, f.acknowledged_at FROM pagaqr_confirmations c JOIN pagaqr_fulfillments f USING (order_id) WHERE c.order_id = $1",
          [held.id],
        );
      const before = (await paidEvidence()).rows;
      expect(before).toHaveLength(1);
      const input = { orderId: held.id, verifiedOwner, caseId, at, until, basis };
      expect(await block(db.pool, input)).toBe(true);
      expect(await repo.ownerOf(held.id)).toBeUndefined();
      expect(await purge(db.pool, until)).toBe(0);
      const status = () =>
        db.pool.query(
          "SELECT retention_basis, buyer_session_hash, released_at FROM store_privacy_blocks WHERE order_id = $1",
          [held.id],
        );
      expect((await status()).rows).toEqual([
        { retention_basis: basis, buyer_session_hash: verifiedOwner, released_at: null },
      ]);
      const releasedAt = new Date(until.getTime() + 60_000);
      const cut = new Date(until.getTime() + 30_000);
      const decision = { orderId: held.id, caseId, releaseCaseId: randomUUID(), at: releasedAt };
      expect(await release(db.pool, { ...decision, at: new Date(until.getTime() - 1) })).toBe(false);
      expect(await release(db.pool, decision)).toBe(true);
      await expect(purge(db.pool, cut)).resolves.toBe(0);
      await expect(
        db.pool.query(
          "UPDATE store_privacy_blocks SET buyer_session_hash = NULL, purged_at = $2 WHERE order_id = $1",
          [held.id, cut],
        ),
      ).rejects.toMatchObject({ code: "23514" });
      expect(await purge(db.pool, releasedAt)).toBe(1);
      expect((await paidEvidence()).rows).toEqual(before);
      expect(await repo.ownerOf(held.id)).toBeUndefined();
      expect((await status()).rows).toEqual([
        { retention_basis: basis, buyer_session_hash: null, released_at: releasedAt },
      ]);
    }
  } finally {
    await db.dispose();
  }
});
