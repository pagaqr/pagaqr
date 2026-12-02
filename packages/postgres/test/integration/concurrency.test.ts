import {
  centavosSinValidar,
  type AttemptId,
  type OrderId,
  type OrderSnapshot,
  type SettlingDecision,
} from "pagaqr";
import pg from "pg";
import { afterEach, beforeEach, expect, test } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresPersistence, migrate } from "../../src/index.js";

// Real concurrency against Postgres. A barrier connection holds the attempt's row lock; each adapter
// call is launched only after the previous one is seen waiting on a lock, so the interleaving is
// fixed by the database, never by timers.

let db: IsolatedDatabase;
let appPool: pg.Pool;
beforeEach(async () => {
  db = await isolatedDatabase();
  await migrate(db.pool);
  appPool = new pg.Pool({ connectionString: db.url, max: 4 });
});
afterEach(async () => {
  await appPool.end();
  await db.dispose();
});

const minutes = (n: number) => n * 60_000;
const snapshot = (version = 1): OrderSnapshot => ({
  orderId: "ord-c" as OrderId,
  version,
  total: centavosSinValidar(15000),
  cancelled: false,
});
const confirm = (transactionId: string): SettlingDecision => ({
  kind: "confirm",
  transactionId,
  amount: centavosSinValidar(15000),
  alerts: [],
});

async function issued(persistence = createPostgresPersistence(appPool), version = 1): Promise<AttemptId> {
  const now = new Date();
  const reserved = await persistence.reserveCharge({
    snapshot: snapshot(version),
    channel: "qr",
    expiresAt: new Date(now.getTime() + minutes(10)),
    now,
  });
  if (!reserved.reserved) throw new Error(`not reserved: ${reserved.reason}`);
  await persistence.recordChargeIssued({
    attemptId: reserved.attempt.attemptId,
    chargeId: `chg-${String(version)}`,
  });
  return reserved.attempt.attemptId;
}

/** Holds the attempt's row lock until released. */
async function barrier(attemptId: AttemptId) {
  const client = await db.pool.connect();
  await client.query("BEGIN");
  await client.query("SELECT 1 FROM pagaqr_attempts WHERE attempt_id = $1 FOR UPDATE", [attemptId]);
  return {
    async release() {
      await client.query("COMMIT");
      client.release();
    },
  };
}

/** Waits until `count` sessions of this database are blocked on a lock. */
async function waitingOnLocks(count: number): Promise<void> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const result = await db.pool.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
    );
    if ((result.rows[0]?.n ?? 0) >= count) return;
    if (Date.now() > deadline) throw new Error(`expected ${String(count)} sessions waiting on a lock`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

const count = async (sql: string) => (await db.pool.query<{ n: number }>(sql)).rows[0]?.n;

test("confirms once under two interleaved connections", async () => {
  const persistence = createPostgresPersistence(appPool);
  const attemptId = await issued(persistence);
  const gate = await barrier(attemptId);
  const first = persistence.applyNotice({
    eventId: "evt-1",
    receivedAt: new Date(),
    attemptId,
    decision: confirm("tx-1"),
  });
  await waitingOnLocks(1);
  const second = persistence.applyNotice({
    eventId: "evt-2",
    receivedAt: new Date(),
    attemptId,
    decision: confirm("tx-1"),
  });
  await waitingOnLocks(2);
  await gate.release();
  expect([await first, await second].sort()).toEqual(["already_confirmed", "confirmed"]);
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(1);
  expect(
    await persistence.takeFulfillmentOrders({ limit: 10, leaseMs: 60_000, now: new Date() }),
  ).toHaveLength(1);
});

test("keeps a second interleaved payment as an incident", async () => {
  const persistence = createPostgresPersistence(appPool);
  const attemptId = await issued(persistence);
  const gate = await barrier(attemptId);
  const first = persistence.applyNotice({
    eventId: "evt-a",
    receivedAt: new Date(),
    attemptId,
    decision: confirm("tx-a"),
  });
  await waitingOnLocks(1);
  const second = persistence.applyNotice({
    eventId: "evt-b",
    receivedAt: new Date(),
    attemptId,
    decision: confirm("tx-b"),
  });
  await waitingOnLocks(2);
  await gate.release();
  expect([await first, await second].sort()).toEqual(["confirmed", "duplicate_payment"]);
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(1);
  expect(
    await count("SELECT count(*)::int AS n FROM pagaqr_incidents WHERE reason = 'duplicate_payment'"),
  ).toBe(1);
});

test("a definite rejection is not overwritten by a racing confirmation", async () => {
  const persistence = createPostgresPersistence(appPool);
  const attemptId = await issued(persistence);
  const gate = await barrier(attemptId);
  const rejection = persistence.recordChargeFailed({ attemptId });
  await waitingOnLocks(1);
  const notice = persistence.applyNotice({
    eventId: "evt-r",
    receivedAt: new Date(),
    attemptId,
    decision: confirm("tx-r"),
  });
  await waitingOnLocks(2);
  await gate.release();
  await rejection;
  expect(await notice).toBe("not_pending");
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(0);
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_incidents WHERE reason = 'late_payment'")).toBe(
    1,
  );
});

test("rejects a second confirmation, transaction or notice in the database", async () => {
  const persistence = createPostgresPersistence(appPool);
  const attemptId = await issued(persistence);
  expect(
    await persistence.applyNotice({
      eventId: "evt-u",
      receivedAt: new Date(),
      attemptId,
      decision: confirm("tx-u"),
    }),
  ).toBe("confirmed");
  const insertConfirmation = (orderId: string, transactionId: string) =>
    db.pool.query(
      "INSERT INTO pagaqr_confirmations (order_id, attempt_id, transaction_id, amount, confirmed_at) VALUES ($1, $2, $3, 15000, now())",
      [orderId, attemptId, transactionId],
    );
  await expect(insertConfirmation("ord-c", "tx-other")).rejects.toMatchObject({ code: "23505" });
  await expect(insertConfirmation("ord-other", "tx-u")).rejects.toMatchObject({ code: "23505" });
  await expect(
    db.pool.query("INSERT INTO pagaqr_events (event_id, received_at) VALUES ('evt-u', now())"),
  ).rejects.toMatchObject({ code: "23505" });
});

test("a failure between confirming and committing leaves nothing behind", async () => {
  const persistence = createPostgresPersistence(appPool);
  const attemptId = await issued(persistence);
  await db.pool.query(`
    CREATE FUNCTION fail_fulfillment() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'fulfillment unavailable'; END $$;
    CREATE TRIGGER fail_fulfillment BEFORE INSERT ON pagaqr_fulfillments
      FOR EACH ROW EXECUTE FUNCTION fail_fulfillment();
  `);
  await expect(
    persistence.applyNotice({
      eventId: "evt-f",
      receivedAt: new Date(),
      attemptId,
      decision: confirm("tx-f"),
    }),
  ).rejects.toThrow("fulfillment unavailable");
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(0);
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_fulfillments")).toBe(0);
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_events")).toBe(0);
  expect(await persistence.findAttempt({ attemptId })).toMatchObject({ state: "charge_issued" });

  await db.pool.query("DROP TRIGGER fail_fulfillment ON pagaqr_fulfillments");
  expect(
    await persistence.applyNotice({
      eventId: "evt-f",
      receivedAt: new Date(),
      attemptId,
      decision: confirm("tx-f"),
    }),
  ).toBe("confirmed");
});

test("an uncertain attempt survives a restart and blocks until it expires", async () => {
  const before = createPostgresPersistence(appPool);
  const now = new Date();
  const reserved = await before.reserveCharge({
    snapshot: snapshot(),
    channel: "qr",
    expiresAt: new Date(now.getTime() + minutes(10)),
    now,
  });
  if (!reserved.reserved) throw new Error("not reserved");
  await before.recordChargeUncertain({ attemptId: reserved.attempt.attemptId });
  await appPool.end();

  appPool = new pg.Pool({ connectionString: db.url, max: 4 });
  const after = createPostgresPersistence(appPool);
  const again = (at: Date) =>
    after.reserveCharge({
      snapshot: snapshot(),
      channel: "qr",
      expiresAt: new Date(at.getTime() + minutes(10)),
      now: at,
    });
  expect(await again(now)).toEqual({ reserved: false, reason: "active_attempt" });
  expect(await again(new Date(now.getTime() + minutes(11)))).toMatchObject({ reserved: true });
});

test("a paid order never gets a new attempt under interleaving", async () => {
  const persistence = createPostgresPersistence(appPool);
  const attemptId = await issued(persistence);
  const gate = await barrier(attemptId);
  const notice = persistence.applyNotice({
    eventId: "evt-p",
    receivedAt: new Date(),
    attemptId,
    decision: confirm("tx-p"),
  });
  await waitingOnLocks(1);
  const now = new Date();
  const newer = persistence.reserveCharge({
    snapshot: snapshot(2),
    channel: "qr",
    expiresAt: new Date(now.getTime() + minutes(10)),
    now,
  });
  await waitingOnLocks(2);
  await gate.release();
  expect(await notice).toBe("confirmed");
  expect(await newer).toEqual({ reserved: false, reason: "order_already_paid" });
});

test("two newer versions leave a single active attempt, of the highest version", async () => {
  const persistence = createPostgresPersistence(appPool);
  const attemptId = await issued(persistence);
  const gate = await barrier(attemptId);
  const now = new Date();
  const reserve = (version: number) =>
    persistence.reserveCharge({
      snapshot: snapshot(version),
      channel: "qr",
      expiresAt: new Date(now.getTime() + minutes(10)),
      now,
    });
  const v2 = reserve(2);
  await waitingOnLocks(1);
  const v3 = reserve(3);
  await waitingOnLocks(2);
  await gate.release();
  await Promise.all([v2, v3]);
  const active = await db.pool.query<{ order_version: number }>(
    "SELECT order_version FROM pagaqr_attempts WHERE state IN ('pending', 'charge_issued', 'charge_uncertain') AND NOT cancelled",
  );
  expect(active.rows).toEqual([{ order_version: 3 }]);
});
