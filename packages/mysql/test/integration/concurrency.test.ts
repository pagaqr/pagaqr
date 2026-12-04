import { setTimeout as sleep } from "node:timers/promises";
import type mysql from "mysql2/promise";
import type { AttemptId, Centavos, OrderId, OrderSnapshot, SettlingDecision } from "pagaqr";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createMysqlPersistence, migrate } from "../../src/index.js";
import { type IsolatedDatabase, isolatedDatabase } from "./support/database.js";

const now = new Date("2026-12-02T12:00:00Z");
const expiresAt = new Date(now.getTime() + 600_000);
const snapshot = (orderId: string): OrderSnapshot => ({
  orderId: orderId as OrderId,
  version: 1,
  total: 15_000 as Centavos,
  cancelled: false,
});
const confirm = (transactionId: string): SettlingDecision => ({
  kind: "confirm",
  transactionId,
  amount: 15_000 as Centavos,
  alerts: [],
});
const ORDER_LOCK =
  "INSERT INTO pagaqr_locks (space, lock_key) VALUES (1, UNHEX(SHA2(?, 256))) ON DUPLICATE KEY UPDATE space = space";

let db: IsolatedDatabase;
let held: mysql.PoolConnection | undefined;
beforeEach(async () => {
  db = await isolatedDatabase();
  await migrate(db.pool);
});
afterEach(async () => {
  held?.release();
  held = undefined;
  await db.dispose();
});

/** Another connection holding the order's lock in an open transaction, as a concurrent operation would. */
async function holdOrder(orderId: string): Promise<mysql.PoolConnection> {
  held = await db.pool.getConnection();
  await held.query("START TRANSACTION");
  await held.query(ORDER_LOCK, [orderId]);
  return held;
}

/** Whether the promise is still pending after a while. */
async function waits(promise: Promise<unknown>): Promise<boolean> {
  const marker = Symbol("pending");
  return (
    (await Promise.race([
      promise.then(
        () => undefined,
        () => undefined,
      ),
      sleep(400, marker),
    ])) === marker
  );
}

async function count(sql: string, values: unknown[] = []): Promise<number> {
  const [rows] = await db.pool.query(sql, values);
  return Number((rows as { n: number }[])[0]?.n);
}

describe("exclusion", () => {
  test("lets only one of many connections reserve the first attempt of a new order", async () => {
    const pools = [db.pool, db.connect("root", decodeURIComponent(new URL(db.url).password))];
    try {
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          createMysqlPersistence(pools[i % 2] ?? db.pool).reserveCharge({
            snapshot: snapshot("ord-first"),
            channel: "qr",
            expiresAt,
            now,
          }),
        ),
      );
      expect(results.filter((result) => result.reserved)).toHaveLength(1);
      expect(results.filter((result) => !result.reserved)).toEqual(
        Array.from({ length: 7 }, () => ({ reserved: false, reason: "active_attempt" })),
      );
      expect(await count("SELECT COUNT(*) AS n FROM pagaqr_attempts")).toBe(1);
    } finally {
      await pools[1]?.end();
    }
  });

  test("waits for the order's lock even before the order has any attempt", async () => {
    const other = await holdOrder("ord-held");
    const reserve = createMysqlPersistence(db.pool).reserveCharge({
      snapshot: snapshot("ord-held"),
      channel: "qr",
      expiresAt,
      now,
    });
    expect(await waits(reserve)).toBe(true);
    // The holder reserves it first and commits; the waiting reservation then sees its attempt.
    await other.query(
      `INSERT INTO pagaqr_attempts (attempt_id, order_id, order_version, amount, channel, state, expires_at, created_at)
       VALUES ('held-attempt', 'ord-held', 1, 15000, 'qr', 'pending', '2026-12-02 12:10:00', '2026-12-02 12:00:00')`,
    );
    await other.query("COMMIT");
    await expect(reserve).resolves.toEqual({ reserved: false, reason: "active_attempt" });
  });

  test("confirms only one of two orders that claim the same transaction at once", async () => {
    const persistence = createMysqlPersistence(db.pool);
    const attempts: AttemptId[] = [];
    for (const order of ["ord-x", "ord-y"]) {
      const reserved = await persistence.reserveCharge({
        snapshot: snapshot(order),
        channel: "qr",
        expiresAt,
        now,
      });
      if (!reserved.reserved) throw new Error("not reserved");
      await persistence.recordChargeIssued({
        attemptId: reserved.attempt.attemptId,
        chargeId: `chg-${order}`,
      });
      attempts.push(reserved.attempt.attemptId);
    }
    const results = await Promise.all(
      attempts.map((attemptId, i) =>
        persistence.applyNotice({
          eventId: `evt-${String(i)}`,
          receivedAt: now,
          attemptId,
          decision: confirm("tx-same"),
        }),
      ),
    );
    expect(results.filter((result) => result === "confirmed")).toHaveLength(1);
    expect(await count("SELECT COUNT(*) AS n FROM pagaqr_confirmations")).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM pagaqr_fulfillments")).toBe(1);
  });

  test("applies one notice id once when two connections deliver it together", async () => {
    const persistence = createMysqlPersistence(db.pool);
    const reserved = await persistence.reserveCharge({
      snapshot: snapshot("ord-n"),
      channel: "qr",
      expiresAt,
      now,
    });
    if (!reserved.reserved) throw new Error("not reserved");
    const { attemptId } = reserved.attempt;
    await persistence.recordChargeIssued({ attemptId, chargeId: "chg-n" });
    const deliver = () =>
      persistence.applyNotice({ eventId: "evt-n", receivedAt: now, attemptId, decision: confirm("tx-n") });
    expect((await Promise.all([deliver(), deliver(), deliver()])).sort()).toEqual([
      "confirmed",
      "duplicate",
      "duplicate",
    ]);
  });
});

describe("rollback", () => {
  test("keeps the previous state when the fulfillment write fails, and a retry confirms once", async () => {
    const persistence = createMysqlPersistence(db.pool);
    const reserved = await persistence.reserveCharge({
      snapshot: snapshot("ord-r"),
      channel: "qr",
      expiresAt,
      now,
    });
    if (!reserved.reserved) throw new Error("not reserved");
    const { attemptId } = reserved.attempt;
    await persistence.recordChargeIssued({ attemptId, chargeId: "chg-r" });
    await db.pool.query(
      `CREATE TRIGGER pagaqr_test_fail BEFORE INSERT ON pagaqr_fulfillments FOR EACH ROW
       SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'synthetic fulfillment failure'`,
    );
    const notice = { eventId: "evt-r", receivedAt: now, attemptId, decision: confirm("tx-r") };
    await expect(persistence.applyNotice(notice)).rejects.toThrow(/synthetic fulfillment failure/);
    expect(await persistence.confirmedTransactionId("ord-r" as OrderId)).toBeNull();
    expect(await persistence.findAttempt({ attemptId })).toMatchObject({ state: "charge_issued" });
    expect(await count("SELECT COUNT(*) AS n FROM pagaqr_events")).toBe(0);
    expect((await persistence.getOrderTimeline("ord-r" as OrderId)).map(({ kind }) => kind)).toEqual([
      "attempt_reserved",
      "charge_issued",
    ]);
    await db.pool.query("DROP TRIGGER pagaqr_test_fail");
    expect(await persistence.applyNotice(notice)).toBe("confirmed");
    expect(await persistence.applyNotice(notice)).toBe("duplicate");
    expect(await persistence.takeFulfillmentOrders({ limit: 10, leaseMs: 1_000, now })).toHaveLength(1);
  });
});

describe("reconnection", () => {
  test("finds the durable attempt from a new pool after a restart between issue and notice", async () => {
    const owner = new URL(db.url);
    const first = db.connect("root", decodeURIComponent(owner.password));
    const reserved = await createMysqlPersistence(first).reserveCharge({
      snapshot: snapshot("ord-restart"),
      channel: "qr",
      expiresAt,
      now,
    });
    if (!reserved.reserved) throw new Error("not reserved");
    await createMysqlPersistence(first).recordChargeIssued({
      attemptId: reserved.attempt.attemptId,
      chargeId: "chg-restart",
    });
    await first.end();
    const restarted = createMysqlPersistence(db.connect("root", decodeURIComponent(owner.password)));
    const found = await restarted.findAttempt({ chargeId: "chg-restart" });
    expect(found).toMatchObject({ attemptId: reserved.attempt.attemptId, state: "charge_issued" });
    expect(
      await restarted.applyNotice({
        eventId: "evt-restart",
        receivedAt: now,
        attemptId: reserved.attempt.attemptId,
        decision: confirm("tx-restart"),
      }),
    ).toBe("confirmed");
  });

  test("rejects an operation whose connection is lost and leaves nothing half written", async () => {
    await holdOrder("ord-lost");
    const persistence = createMysqlPersistence(db.pool);
    const reserve = () =>
      persistence.reserveCharge({ snapshot: snapshot("ord-lost"), channel: "qr", expiresAt, now });
    const lost = reserve();
    expect(await waits(lost)).toBe(true);
    // The server drops the connection that waits on the lock, as a failover or a network cut would.
    const [waiting] = await db.pool.query(
      `SELECT ID AS id FROM information_schema.PROCESSLIST
       WHERE DB = DATABASE() AND INFO LIKE 'INSERT INTO pagaqr_locks%' AND ID <> CONNECTION_ID()`,
    );
    const [victim] = waiting as { id: number }[];
    expect(victim).toBeDefined();
    await db.pool.query(`KILL ${String(victim?.id)}`);
    await expect(lost).rejects.toThrow();
    await held?.query("ROLLBACK");
    expect(await reserve()).toMatchObject({ reserved: true });
    expect(await count("SELECT COUNT(*) AS n FROM pagaqr_attempts WHERE order_id = 'ord-lost'")).toBe(1);
  });
});
