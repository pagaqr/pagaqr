import { centavosSinValidar, type AttemptId, type OrderId, type PaymentDecision } from "pagaqr";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import pg from "pg";
import {
  createPostgresPersistence,
  editUnpaidOrder,
  migrate,
  type PostgresPersistence,
  type ReadPostgresOrderSnapshot,
} from "../../src/index.js";

let db: IsolatedDatabase;
beforeEach(async () => {
  db = await isolatedDatabase();
  await migrate(db.pool);
});
afterEach(async () => {
  await db.dispose();
});

const confirm: PaymentDecision = {
  kind: "confirm",
  transactionId: "tx-1",
  amount: centavosSinValidar(15000),
  alerts: [],
};

async function issuedAttempt() {
  const persistence = createPostgresPersistence(db.pool);
  const reserved = await persistence.reserveCharge({
    snapshot: { orderId: "ord-1" as OrderId, version: 1, total: centavosSinValidar(15000), cancelled: false },
    channel: "qr",
    expiresAt: new Date(Date.now() + 600_000),
    now: new Date(),
  });
  if (!reserved.reserved) throw new Error("not reserved");
  await persistence.recordChargeIssued({ attemptId: reserved.attempt.attemptId, chargeId: "chg-1" });
  return { persistence, attemptId: reserved.attempt.attemptId };
}

const count = async (table: string) =>
  (await db.pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]?.n;

test("edits an unpaid order but never calls the edit for a paid order", async () => {
  const { persistence, attemptId } = await issuedAttempt();
  const orderId = "ord-1" as OrderId;
  await db.pool.query("CREATE TABLE fixture_cart (version int); INSERT INTO fixture_cart VALUES (1)");
  expect(
    await editUnpaidOrder(db.pool, orderId, async (client) => {
      const updated = await client.query("UPDATE fixture_cart SET version = 2 WHERE version = 1");
      return updated.rowCount === 1;
    }),
  ).toBe(true);
  expect(await persistence.applyReconciliation({ attemptId, decidedAt: new Date(), decision: confirm })).toBe(
    "confirmed",
  );
  const forbidden = vi.fn(() => Promise.resolve(true));
  expect(await editUnpaidOrder(db.pool, orderId, forbidden)).toBe(false);
  expect(forbidden).not.toHaveBeenCalled();
  expect((await db.pool.query("SELECT version FROM fixture_cart")).rows).toEqual([{ version: 2 }]);
});

test("reads the store snapshot on the transaction connection", async () => {
  const orderId = "ord-live" as OrderId;
  const at = new Date("2026-12-02T12:00:00Z");
  await db.pool.query("CREATE TABLE fixture_cart (version int); INSERT INTO fixture_cart VALUES (2)");
  const snapshot = { orderId, version: 1, total: centavosSinValidar(15000), cancelled: false };
  const readOrderSnapshot = vi.fn<ReadPostgresOrderSnapshot>(async (client, id) => {
    expect(id).toBe(orderId);
    const { rows } = await client.query<{ version: number; locked: boolean }>(
      `SELECT version, EXISTS (
           SELECT 1 FROM pg_locks WHERE pid = pg_backend_pid() AND locktype = 'advisory'
             AND classid = 4718202 AND objid = hashtext($1)::oid AND objsubid = 2 AND granted
         ) AS locked FROM fixture_cart`,
      [id],
    );
    const row = rows[0];
    expect(row?.locked).toBe(true);
    return row && { ...snapshot, version: row.version };
  });
  const persistence = createPostgresPersistence(db.pool, { readOrderSnapshot });
  expect(
    await persistence.reserveCharge({
      snapshot,
      channel: "qr",
      now: at,
      expiresAt: new Date(at.getTime() + 600_000),
    }),
  ).toEqual({ reserved: false, reason: "order_changed" });
  expect(readOrderSnapshot).toHaveBeenCalledTimes(1);
  expect(await persistence.findAttempt({ orderId })).toBeUndefined();
});

test.each(["missing", "different"] as const)(
  "refuses a reservation when the reader returns a %s order",
  async (result) => {
    const orderId = "ord-live" as OrderId;
    const snapshot = { orderId, version: 1, total: centavosSinValidar(15000), cancelled: false };
    const persistence = createPostgresPersistence(db.pool, {
      readOrderSnapshot: () =>
        Promise.resolve(result === "missing" ? undefined : { ...snapshot, orderId: "ord-other" as OrderId }),
    });
    const now = new Date("2026-12-02T12:00:00Z");
    expect(
      await persistence.reserveCharge({
        snapshot,
        channel: "qr",
        now,
        expiresAt: new Date(now.getTime() + 60_000),
      }),
    ).toEqual({ reserved: false, reason: "order_changed" });
    expect(await persistence.findAttempt({ orderId })).toBeUndefined();
  },
);

test("applies a notice once: records the event and confirms the order in one transaction", async () => {
  const { persistence, attemptId } = await issuedAttempt();
  const at = new Date();
  expect(
    await persistence.applyNotice({ eventId: "msg-1", receivedAt: at, attemptId, decision: confirm }),
  ).toBe("confirmed");
  expect(await count("pagaqr_confirmations")).toBe(1);
  expect(
    await persistence.applyNotice({ eventId: "msg-1", receivedAt: at, attemptId, decision: confirm }),
  ).toBe("duplicate");
  expect(await persistence.confirmedTransactionId("ord-1" as OrderId)).toBe("tx-1");
});

test("confirms only a pending attempt", async () => {
  const { persistence, attemptId } = await issuedAttempt();
  await db.pool.query("UPDATE pagaqr_attempts SET state = 'expired' WHERE attempt_id = $1", [attemptId]);
  expect(
    await persistence.applyNotice({ eventId: "msg-1", receivedAt: new Date(), attemptId, decision: confirm }),
  ).toBe("not_pending");
  expect(await count("pagaqr_confirmations")).toBe(0);
});

test("reapplying the transaction that confirmed the order changes nothing", async () => {
  const { persistence, attemptId } = await issuedAttempt();
  await persistence.applyNotice({ eventId: "msg-1", receivedAt: new Date(), attemptId, decision: confirm });
  expect(
    await persistence.applyNotice({ eventId: "rec-1", receivedAt: new Date(), attemptId, decision: confirm }),
  ).toBe("already_confirmed");
  expect(await count("pagaqr_confirmations")).toBe(1);
  expect(await count("pagaqr_incidents")).toBe(0);
});

test("records a second payment of a paid order as a duplicate payment incident", async () => {
  const { persistence, attemptId } = await issuedAttempt();
  await persistence.applyNotice({ eventId: "msg-1", receivedAt: new Date(), attemptId, decision: confirm });
  const second: PaymentDecision = { ...confirm, transactionId: "tx-2" };
  expect(
    await persistence.applyNotice({ eventId: "msg-2", receivedAt: new Date(), attemptId, decision: second }),
  ).toBe("duplicate_payment");
  const incidents = await db.pool.query<{ reason: string; transaction_id: string }>(
    "SELECT reason, transaction_id FROM pagaqr_incidents",
  );
  expect(incidents.rows).toEqual([{ reason: "duplicate_payment", transaction_id: "tx-2" }]);
  expect(await count("pagaqr_confirmations")).toBe(1);
});

test("records an incident without confirming", async () => {
  const { persistence, attemptId } = await issuedAttempt();
  const incident: PaymentDecision = { kind: "incident", reason: "amount_short", transactionId: "tx-1" };
  expect(
    await persistence.applyNotice({
      eventId: "msg-1",
      receivedAt: new Date(),
      attemptId,
      decision: incident,
    }),
  ).toBe("incident");
  expect(await count("pagaqr_incidents")).toBe(1);
  expect(await count("pagaqr_confirmations")).toBe(0);
});

test("finds the attempt by its charge", async () => {
  const { persistence, attemptId } = await issuedAttempt();
  expect(await persistence.findAttempt({ chargeId: "chg-1" })).toMatchObject({
    attemptId,
    orderId: "ord-1",
    orderVersion: 1,
    channel: "qr",
    state: "charge_issued",
    chargeId: "chg-1",
    cancelled: false,
  });
  expect(await persistence.findAttempt({ chargeId: "unknown" })).toBeUndefined();
});

test("keeps a payment for an attempt that is no longer pending as a late payment", async () => {
  const { persistence, attemptId } = await issuedAttempt();
  await persistence.recordChargeFailed({ attemptId });
  expect(
    await persistence.applyNotice({
      eventId: "msg-late",
      receivedAt: new Date(),
      attemptId,
      decision: confirm,
    }),
  ).toBe("not_pending");
  const incidents = await db.pool.query<{ reason: string; transaction_id: string }>(
    "SELECT reason, transaction_id FROM pagaqr_incidents",
  );
  expect(incidents.rows).toEqual([{ reason: "late_payment", transaction_id: "tx-1" }]);
});

test("a connection lost inside a transaction leaves the pool and the next call works", async () => {
  const { persistence, attemptId } = await issuedAttempt();
  await db.pool.query(`
    CREATE FUNCTION drop_connection() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM pg_terminate_backend(pg_backend_pid()); RETURN NEW; END $$;
    CREATE TRIGGER drop_connection BEFORE INSERT ON pagaqr_events
      FOR EACH ROW WHEN (NEW.event_id = 'msg-drop') EXECUTE FUNCTION drop_connection();
  `);
  await expect(
    persistence.applyNotice({ eventId: "msg-drop", receivedAt: new Date(), attemptId, decision: confirm }),
  ).rejects.toThrow();
  for (let i = 0; i < 4; i++) {
    expect(await persistence.confirmedTransactionId("ord-1" as OrderId)).toBeNull();
  }
  expect(
    await persistence.applyNotice({
      eventId: "msg-after",
      receivedAt: new Date(),
      attemptId,
      decision: confirm,
    }),
  ).toBe("confirmed");
});

/** A pool whose sessions default to repeatable read, as a server may be configured. */
async function repeatableReadPool(): Promise<pg.Pool> {
  await db.pool.query(`ALTER DATABASE ${db.name} SET default_transaction_isolation = 'repeatable read'`);
  const pool = new pg.Pool({ connectionString: db.url, max: 8 });
  const level = await pool.query<{ level: string }>(
    "SELECT current_setting('default_transaction_isolation') AS level",
  );
  expect(level.rows[0]?.level).toBe("repeatable read");
  return pool;
}

// pg_locks spans the whole cluster, where other batteries run at the same time: every condition
// below names this database.
const WAITING_ON_A_ROW_HERE =
  "locktype = 'transactionid' AND NOT granted AND pid IN (SELECT pid FROM pg_stat_activity WHERE datname = current_database())";

/** Waits until `n` sessions of this database are blocked on a lock of the given SQL condition. */
async function blocked(n: number, condition: string): Promise<void> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const result = await db.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_locks WHERE ${condition}`,
    );
    if ((result.rows[0]?.n ?? 0) >= n) return;
    if (Date.now() > deadline) throw new Error(`expected ${String(n)} sessions blocked`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

test("limits concurrent push sends when the database defaults to repeatable read", async () => {
  // Every reservation takes its order's lock, then waits behind a barrier on the phone's: under a
  // snapshot level each would count the rows as they were before the wait.
  const pool = await repeatableReadPool();
  const barrier = await db.pool.connect();
  try {
    await barrier.query("BEGIN");
    await barrier.query("SELECT pg_advisory_xact_lock(4718203, hashtext('phone-rr'))");
    const persistence = createPostgresPersistence(pool);
    const now = new Date();
    const pending = Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        persistence.reserveCharge({
          snapshot: {
            orderId: `ord-rr-${String(i)}` as OrderId,
            version: 1,
            total: centavosSinValidar(15000),
            cancelled: false,
          },
          channel: "push",
          phoneKey: "phone-rr",
          pushLimit: { max: 3, windowMs: 600_000 },
          expiresAt: new Date(now.getTime() + 600_000),
          now,
        }),
      ),
    );
    await blocked(
      8,
      "locktype = 'advisory' AND NOT granted AND classid = 4718203 AND database = (SELECT oid FROM pg_database WHERE datname = current_database())",
    );
    await barrier.query("COMMIT");
    const results = await pending;
    expect(results.filter((result) => result.reserved)).toHaveLength(3);
  } finally {
    await barrier.query("ROLLBACK").catch(() => undefined);
    barrier.release();
    await pool.end();
  }
});

test("acknowledges an order whose lease another worker renews, under repeatable read", async () => {
  const { persistence, attemptId } = await issuedAttempt();
  await persistence.applyNotice({ eventId: "msg-ack", receivedAt: new Date(), attemptId, decision: confirm });
  expect(await persistence.takeFulfillmentOrders({ limit: 1, leaseMs: 1, now: new Date() })).toHaveLength(1);
  const pool = await repeatableReadPool();
  const barrier = await db.pool.connect();
  try {
    // Another worker renews the lease of the same row while the acknowledgement waits on it.
    await barrier.query("BEGIN");
    await barrier.query("UPDATE pagaqr_fulfillments SET lease_until = now() WHERE order_id = 'ord-1'");
    const now = new Date("2026-12-02T13:05:00.000Z");
    const acknowledged = createPostgresPersistence(pool).acknowledgeFulfillment({
      orderId: "ord-1" as OrderId,
      now,
    });
    await blocked(1, WAITING_ON_A_ROW_HERE);
    await barrier.query("COMMIT");
    await expect(acknowledged).resolves.toBeUndefined();
    const row = await db.pool.query<{ acknowledged_at: Date }>(
      "SELECT acknowledged_at FROM pagaqr_fulfillments WHERE order_id = 'ord-1'",
    );
    expect(row.rows[0]?.acknowledged_at).toEqual(now);
  } finally {
    await barrier.query("ROLLBACK").catch(() => undefined);
    barrier.release();
    await pool.end();
  }
});

const recordings = [
  {
    name: "recordChargeIssued",
    from: "pending",
    to: "charge_issued",
    record: (p: PostgresPersistence, attemptId: AttemptId) =>
      p.recordChargeIssued({ attemptId, chargeId: "chg-rr" }),
  },
  {
    name: "recordChargeUncertain",
    from: "pending",
    to: "charge_uncertain",
    record: (p: PostgresPersistence, attemptId: AttemptId) => p.recordChargeUncertain({ attemptId }),
  },
  {
    name: "recordChargeFailed",
    from: "charge_issued",
    to: "expired",
    record: (p: PostgresPersistence, attemptId: AttemptId) => p.recordChargeFailed({ attemptId }),
  },
] as const;

test.each(recordings)(
  "$name records over a row another session touches, under repeatable read",
  async (case_) => {
    const persistence = createPostgresPersistence(db.pool);
    const reserved = await persistence.reserveCharge({
      snapshot: {
        orderId: "ord-rec" as OrderId,
        version: 1,
        total: centavosSinValidar(15000),
        cancelled: false,
      },
      channel: "qr",
      expiresAt: new Date(Date.now() + 600_000),
      now: new Date(),
    });
    if (!reserved.reserved) throw new Error("not reserved");
    const attemptId = reserved.attempt.attemptId;
    if (case_.from === "charge_issued")
      await persistence.recordChargeIssued({ attemptId, chargeId: "chg-0" });
    const pool = await repeatableReadPool();
    const barrier = await db.pool.connect();
    try {
      // Another session rewrites the same row, without changing its state, while the write waits.
      await barrier.query("BEGIN");
      await barrier.query("UPDATE pagaqr_attempts SET cancelled = cancelled WHERE attempt_id = $1", [
        attemptId,
      ]);
      const recorded = case_.record(createPostgresPersistence(pool), attemptId);
      await blocked(1, WAITING_ON_A_ROW_HERE);
      await barrier.query("COMMIT");
      await expect(recorded).resolves.toBeUndefined();
      expect(await persistence.findAttempt({ attemptId })).toMatchObject({ state: case_.to });
    } finally {
      await barrier.query("ROLLBACK").catch(() => undefined);
      barrier.release();
      await pool.end();
    }
  },
);

/** Whether a session of this database comes to wait on the given advisory lock space. */
async function waitsOnSpace(space: number): Promise<boolean> {
  const deadline = Date.now() + 5_000;
  for (;;) {
    const result = await db.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND classid = $1
         AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
      [space],
    );
    if ((result.rows[0]?.n ?? 0) >= 1) return true;
    if (Date.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

test("keeps no refund for money a concurrent confirmation already took", async () => {
  const { persistence, attemptId } = await issuedAttempt();
  const barrier = await db.pool.connect();
  try {
    // A confirmation of tx-race in flight: it holds the transaction, as the reconciler's would.
    await barrier.query("BEGIN");
    await barrier.query("SELECT pg_advisory_xact_lock(4718206, hashtext('tx-race'))");
    await barrier.query(
      `INSERT INTO pagaqr_confirmations (order_id, attempt_id, transaction_id, amount, confirmed_at)
       VALUES ('ord-1', $1, 'tx-race', 15000, now())`,
      [attemptId],
    );
    // The notice that found no attempt for the same money waits for it, and then keeps nothing aside.
    const notice = persistence.recordNotice({
      eventId: "evt-race",
      receivedAt: new Date(),
      incident: { reason: "unknown_attempt", transactionId: "tx-race" },
    });
    expect(await waitsOnSpace(4718206)).toBe(true);
    await barrier.query("COMMIT");
    await notice;
    expect(await persistence.listIncidents({ limit: 10 })).toEqual([]);
  } finally {
    await barrier.query("ROLLBACK").catch(() => undefined);
    barrier.release();
  }
});
