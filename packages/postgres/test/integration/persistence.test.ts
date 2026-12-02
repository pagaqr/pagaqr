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
