import { centavosSinValidar, type OrderId, type PaymentDecision } from "pagaqr";
import { afterEach, beforeEach, expect, test } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresPersistence, migrate } from "../../src/index.js";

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
