import type { Centavos, OrderId, PersistencePort } from "pagaqr";
import { afterEach, beforeEach, expect, test } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresPersistence, migrate } from "../../src/index.js";

const now = new Date("2026-12-03T12:00:00Z");
const orderId = "timeline-cart" as OrderId;
let db: IsolatedDatabase;
let port: PersistencePort;

beforeEach(async () => {
  db = await isolatedDatabase();
  await migrate(db.pool);
  port = createPostgresPersistence(db.pool);
});
afterEach(async () => {
  await db.dispose();
});

async function payment() {
  const result = await port.reserveCharge({
    snapshot: { orderId, version: 1, total: 100 as Centavos, cancelled: false },
    channel: "push",
    phoneKey: "only-the-attempt-may-store-this",
    now,
    expiresAt: new Date(now.getTime() + 600_000),
  });
  if (!result.reserved) throw new Error("expected a reservation");
  const { attemptId } = result.attempt;
  await port.recordChargeIssued({ attemptId, chargeId: "gateway-charge-for-the-attempt-only" });
  return () =>
    port.applyNotice({
      attemptId,
      eventId: "gateway-notice-for-deduplication-only",
      receivedAt: now,
      decision: {
        kind: "confirm",
        transactionId: "gateway-transaction-for-support-only",
        amount: 100 as Centavos,
        alerts: [],
      },
    });
}

test("rolls confirmation and its notice back when the timeline is unavailable", async () => {
  expect("getOrderTimeline" in port).toBe(true);
  const confirm = await payment();
  await db.pool.query(`
    ALTER TABLE pagaqr_order_timeline ADD CONSTRAINT reject_confirmed CHECK (kind <> 'payment_confirmed')
  `);
  const outcome = await confirm().then(
    () => null,
    (error: unknown) => error,
  );
  expect(outcome).toMatchObject({ code: "23514", constraint: "reject_confirmed" });
  expect(await port.confirmedTransactionId(orderId)).toBeNull();
  expect(await port.findAttempt({ orderId })).toMatchObject({ state: "charge_issued" });
  expect(await port.takeFulfillmentOrders({ limit: 1, leaseMs: 60_000, now })).toEqual([]);
  expect((await port.getOrderTimeline(orderId)).map(({ kind }) => kind)).toEqual([
    "attempt_reserved",
    "charge_issued",
  ]);
  await db.pool.query("ALTER TABLE pagaqr_order_timeline DROP CONSTRAINT reject_confirmed");
  expect(await confirm()).toBe("confirmed"); // The same notice id was rolled back as well.
});

test("rolls the timeline back when the transition cannot commit", async () => {
  const confirm = await payment();
  await db.pool.query(`
    CREATE FUNCTION reject_delivery_commit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'the outbox cannot commit'; END $$;
    CREATE CONSTRAINT TRIGGER reject_delivery_commit AFTER INSERT ON pagaqr_fulfillments
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reject_delivery_commit();
  `);
  await expect(confirm()).rejects.toThrow("the outbox cannot commit");
  expect(await port.confirmedTransactionId(orderId)).toBeNull();
  expect((await port.getOrderTimeline(orderId)).map(({ kind }) => kind)).toEqual([
    "attempt_reserved",
    "charge_issued",
  ]);
});

test("stores and returns only the closed set of timeline fields", async () => {
  const confirm = await payment();
  expect(await confirm()).toBe("confirmed");
  const { rows } = await db.pool.query<Record<string, unknown>>(
    "SELECT * FROM pagaqr_order_timeline WHERE order_id = $1 ORDER BY entry_id",
    [orderId],
  );
  expect(rows).toHaveLength(3);
  expect(Object.keys(rows[0] ?? {}).sort()).toEqual([
    "amount",
    "channel",
    "entry_id",
    "kind",
    "occurred_at",
    "order_id",
    "order_version",
    "reason",
  ]);
  expect((await port.getOrderTimeline(orderId))[0]).toEqual({
    kind: "attempt_reserved",
    occurredAt: now,
    channel: "push",
    amount: 100,
    orderVersion: 1,
    reason: null,
  });
});
