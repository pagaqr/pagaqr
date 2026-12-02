import { expect, test, vi } from "vitest";
import { createCaptureReceiver } from "../../src/receiver.js";
import { postgresCaptureStore } from "../../src/store.js";
import { database, notice, openForTest, options, RAW, signedHeaders } from "../support/fixtures.js";

test("acknowledges only after the capture commit is visible", async () => {
  const db = await database();
  const observer = await db.pool.connect();
  const gate = 495723;
  let delivery: Promise<Response> | undefined;
  try {
    await observer.query(`
      CREATE FUNCTION pause_capture_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN PERFORM pg_advisory_xact_lock(${gate}); RETURN NEW; END $$;
      CREATE CONSTRAINT TRIGGER monitor_capture_commit
        AFTER INSERT ON capture_notices DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION pause_capture_commit();
      SELECT pg_advisory_lock(${gate});
    `);
    const receive = createCaptureReceiver(await options(postgresCaptureStore(db.pool)));
    let acknowledged = false;
    delivery = receive(notice()).then((response) => {
      acknowledged = response.ok;
      return response;
    });
    await vi.waitFor(
      async () => {
        const { rows } = await observer.query(
          "SELECT 1 FROM pg_locks WHERE locktype='advisory' AND objid=$1 AND NOT granted",
          [gate],
        );
        expect(rows).toHaveLength(1);
      },
      { timeout: 5000 },
    );
    expect(acknowledged).toBe(false);
    expect((await observer.query("SELECT 1 FROM capture_notices")).rowCount).toBe(0);
    await observer.query("SELECT pg_advisory_unlock($1)", [gate]);
    expect((await delivery).status).toBe(204);
    expect((await observer.query("SELECT 1 FROM capture_notices")).rowCount).toBe(1);
  } finally {
    await observer.query("SELECT pg_advisory_unlock($1)", [gate]);
    await delivery;
    observer.release();
    await db.dispose();
  }
});

test("rolls back failed writes and commits and lets the same notice retry", async () => {
  const db = await database();
  try {
    const receive = createCaptureReceiver(await options(postgresCaptureStore(db.pool)));
    await db.pool.query("ALTER TABLE capture_deliveries ADD CONSTRAINT fail_write CHECK (false)");
    expect((await receive(notice())).status).toBe(503);
    expect((await db.pool.query("SELECT 1 FROM capture_notices")).rowCount).toBe(0);
    await db.pool.query(`
      ALTER TABLE capture_deliveries DROP CONSTRAINT fail_write;
      CREATE FUNCTION reject_capture_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'synthetic commit error'; END $$;
      CREATE CONSTRAINT TRIGGER fail_commit
        AFTER INSERT ON capture_notices DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION reject_capture_commit();
    `);
    expect((await receive(notice())).status).toBe(503);
    expect((await db.pool.query("SELECT 1 FROM capture_deliveries")).rowCount).toBe(0);
    expect((await db.pool.query("SELECT 1 FROM capture_notices")).rowCount).toBe(0);
    await db.pool.query("DROP TRIGGER fail_commit ON capture_notices");
    expect((await receive(notice())).status).toBe(204);
    expect((await db.pool.query("SELECT 1 FROM capture_notices")).rowCount).toBe(1);
  } finally {
    await db.dispose();
  }
});

test("deduplicates concurrent deliveries and records a different body without replacing the original", async () => {
  const db = await database();
  try {
    const receive = createCaptureReceiver(await options(postgresCaptureStore(db.pool)));
    const results = await Promise.all([receive(notice()), receive(notice())]);
    expect(results.map((response) => response.status)).toEqual([204, 204]);
    const before = await db.pool.query<{ envelope: Buffer }>("SELECT envelope FROM capture_notices");
    const different = Buffer.from('{ "amount":12.34 }');
    expect((await receive(notice(different, signedHeaders(different)))).status).toBe(204);
    const { rows } = await db.pool.query<{ envelope: Buffer; delivery_count: number }>(
      "SELECT envelope, delivery_count FROM capture_notices",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.delivery_count).toBe(2);
    expect(rows[0]?.envelope).toEqual(before.rows[0]?.envelope);
    expect(await openForTest(rows[0]?.envelope ?? Buffer.alloc(0))).toMatchObject({
      body: RAW.toString("base64"),
    });
    const deliveries = await db.pool.query<{ outcome: string; received_at: Date }>(
      "SELECT outcome, received_at FROM capture_deliveries ORDER BY id",
    );
    expect(deliveries.rows.map(({ outcome }) => outcome)).toEqual(["stored", "duplicate", "anomaly"]);
    expect(deliveries.rows.every(({ received_at }) => received_at instanceof Date)).toBe(true);
  } finally {
    await db.dispose();
  }
});
test("advances the last receipt timestamp on redelivery", async () => {
  const db = await database();
  const first = Date.now();
  let now = first;
  const clock = () => now;
  try {
    const config = await options(postgresCaptureStore(db.pool, clock));
    const receive = createCaptureReceiver({ ...config, clock });
    expect((await receive(notice())).status).toBe(204);
    now += 1000;
    expect((await receive(notice())).status).toBe(204);
    const { rows } = await db.pool.query<{
      first_received_at: Date;
      last_received_at: Date;
      delivery_count: number;
    }>("SELECT first_received_at, last_received_at, delivery_count FROM capture_notices");
    expect(rows).toEqual([
      { first_received_at: new Date(first), last_received_at: new Date(now), delivery_count: 2 },
    ]);
  } finally {
    await db.dispose();
  }
});
