import { createHmac, randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import type { OrderId } from "pagaqr";
import pg from "pg";
import { afterEach, beforeEach, expect, test } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import {
  createPostgresPhoneCounter,
  createPostgresQrStore,
  grantApplicationRole,
  migrate,
} from "../../src/index.js";

// The QR and the phones of a session, shared by every instance of the routes through the store's
// database, used with the application role the store deploys.

const SECRET = "a-shared-phone-counter-secret-of-32+";
const ORDER = "ord-shared" as OrderId;
let db: IsolatedDatabase;
let role: string;
let app: pg.Pool;
let nowMs: number;
const clock = { now: () => new Date(nowMs) };

beforeEach(async () => {
  db = await isolatedDatabase();
  await migrate(db.pool);
  role = `pagaqr_app_${randomBytes(6).toString("hex")}`;
  await db.pool.query(`CREATE ROLE ${role}`);
  await grantApplicationRole(db.pool, role);
  app = new pg.Pool({ connectionString: db.url, max: 8, options: `-c role=${role}` });
  nowMs = Date.now();
});
afterEach(async () => {
  await app.end();
  await db.pool.query(`DROP OWNED BY ${role}`);
  await db.pool.query(`DROP ROLE ${role}`);
  await db.dispose();
});

const material = (expiresInMs: number) => ({
  chargeId: "chg-shared",
  payload: "qr-payload",
  image: "aW1hZ2U=",
  expiresAtMs: nowMs + expiresInMs,
});

/** The live charge the QR belongs to: the store keeps only the QR of an issued, uncancelled charge. */
async function liveCharge(state = "charge_issued", cancelled = false) {
  await db.pool.query(
    `INSERT INTO pagaqr_attempts (attempt_id, order_id, order_version, amount, channel, state, charge_id, expires_at, cancelled)
     VALUES ('att-shared', $1, 1, 15000, 'qr', $2, 'chg-shared', now() + interval '1 hour', $3)`,
    [ORDER, state, cancelled],
  );
}

test("does not serve an expired QR from the shared store", async () => {
  await liveCharge();
  await createPostgresQrStore(app, clock).put(ORDER, material(60_000));
  const other = createPostgresQrStore(app, clock);
  expect(await other.get(ORDER)).toEqual(material(60_000));
  nowMs += 60_000;
  expect(await other.get(ORDER)).toBeUndefined();
});

test.each([
  ["no attempt", undefined],
  ["an expired attempt", "expired"],
  ["a cancelled attempt", "cancelled"],
])("keeps no QR for a charge with %s", async (_name, kind) => {
  if (kind === "expired") await liveCharge("expired");
  if (kind === "cancelled") await liveCharge("charge_issued", true);
  await createPostgresQrStore(app, clock).put(ORDER, material(60_000));
  expect(await createPostgresQrStore(app, clock).get(ORDER)).toBeUndefined();
});

/** Whether `n` sessions of this database come to wait on the counter's session lock. */
async function waitingOnSession(n: number): Promise<boolean> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const result = await db.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND classid = 4718205
         AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
    );
    if ((result.rows[0]?.n ?? 0) >= n) return true;
    if (Date.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

test("detects the fourth phone of a session across instances once", async () => {
  const sessionId = "session-1";
  const first = createPostgresPhoneCounter(app, SECRET);
  const second = createPostgresPhoneCounter(app, SECRET);
  expect(await first.observe({ sessionId, phone: "5511111100", observedAtMs: nowMs })).toBe(false);
  expect(await second.observe({ sessionId, phone: "5511111101", observedAtMs: nowMs })).toBe(false);

  // The third and fourth numbers arrive on different instances before the same session lock opens.
  const sessionKey = createHmac("sha256", SECRET)
    .update("session")
    .update("\0")
    .update(sessionId)
    .digest("hex");
  const barrier = await db.pool.connect();
  try {
    await barrier.query("BEGIN");
    await barrier.query("SELECT pg_advisory_xact_lock(4718205, hashtext($1))", [sessionKey]);
    const pending = Promise.allSettled([
      first.observe({ sessionId, phone: "5511111102", observedAtMs: nowMs }),
      second.observe({ sessionId, phone: "5511111103", observedAtMs: nowMs }),
    ]);
    const bothWaiting = await waitingOnSession(2);
    await barrier.query("COMMIT");
    const results = await pending;
    expect(bothWaiting, "both numbers wait at the same session lock").toBe(true);
    expect(results).toEqual(
      expect.arrayContaining([
        { status: "fulfilled", value: false },
        { status: "fulfilled", value: true },
      ]),
    );
  } finally {
    await barrier.query("ROLLBACK").catch(() => undefined);
    barrier.release();
  }
  // An hour later the window starts over.
  const later = createPostgresPhoneCounter(app, SECRET);
  const after = [];
  for (let i = 0; i < 4; i++) {
    after.push(
      await later.observe({
        sessionId,
        phone: `55222222${String(i)}0`,
        observedAtMs: nowMs + 3_600_001,
      }),
    );
  }
  expect(after).toEqual([false, false, false, true]);
});

test("forgets every session older than an hour", async () => {
  const counter = createPostgresPhoneCounter(app, SECRET);
  await counter.observe({ sessionId: "session-a", phone: "5544440001", observedAtMs: nowMs });
  await counter.observe({ sessionId: "session-b", phone: "5544440002", observedAtMs: nowMs + 2 * 3_600_000 });
  expect(
    (await db.pool.query<{ n: number }>("SELECT count(*)::int AS n FROM pagaqr_session_phones")).rows[0]?.n,
  ).toBe(1);
});

test("stores only keyed hashes of sessions and phones", async () => {
  await createPostgresPhoneCounter(app, SECRET).observe({
    sessionId: "session-visible",
    phone: "5533334444",
    observedAtMs: nowMs,
  });
  const rows = await db.pool.query("SELECT * FROM pagaqr_session_phones");
  expect(rows.rowCount).toBe(1);
  const stored = JSON.stringify(rows.rows);
  expect(stored).not.toContain("5533334444");
  expect(stored).not.toContain("session-visible");
  expect(() => createPostgresPhoneCounter(app, "short")).toThrow(/secret/);
});

test("counts only the last hour while another prune holds older rows", async () => {
  const counter = createPostgresPhoneCounter(app, SECRET);
  // Three phones of the session from two hours ago.
  for (let i = 0; i < 3; i++) {
    await counter.observe({
      sessionId: "session-old",
      phone: `557777000${String(i)}`,
      observedAtMs: nowMs - 7_200_000,
    });
  }
  // Another session's prune holds them, so this observation's prune skips them.
  const barrier = await db.pool.connect();
  try {
    await barrier.query("BEGIN");
    await barrier.query("SELECT 1 FROM pagaqr_session_phones FOR UPDATE");
    expect(
      await counter.observe({ sessionId: "session-old", phone: "5577770099", observedAtMs: nowMs }),
    ).toBe(false);
  } finally {
    await barrier.query("ROLLBACK").catch(() => undefined);
    barrier.release();
  }
});

test("survives a connection lost while it writes a QR", async () => {
  // A client whose connection drops during the write: pg reports it on the query and, later, on the client itself.
  const client = Object.assign(new EventEmitter(), {
    query: (text: string) => {
      // The backend dies right after answering the check, while the client sits checked out between queries.
      if (text.includes("FROM pagaqr_attempts"))
        return new Promise((resolve) =>
          setImmediate(() => {
            resolve({ rowCount: 1, rows: [{}] });
            // Still checked out: the put goes on only once this macrotask ends.
            client.emit("error", new Error("terminating connection due to administrator command"));
          }),
        );
      if (text.includes("INSERT INTO pagaqr_qr_material"))
        return Promise.reject(new Error("Client was closed and is not queryable"));
      return Promise.resolve({ rowCount: 0, rows: [] });
    },
    release: () => undefined,
  });
  const pool = {
    connect: () => Promise.resolve(client),
    query: () => Promise.resolve({ rowCount: 0, rows: [] }),
  };
  const escaped: unknown[] = [];
  const capture = (error: unknown) => escaped.push(error);
  process.on("uncaughtException", capture);
  try {
    await expect(createPostgresQrStore(pool as never, clock).put(ORDER, material(60_000))).rejects.toThrow();
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    expect(escaped).toEqual([]);
  } finally {
    process.off("uncaughtException", capture);
  }
});
