import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import type { ClientSession } from "mongodb";
import type { AttemptId, Centavos, OrderId, OrderSnapshot, SettlingDecision } from "pagaqr";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createMongoPersistence, migrate } from "../../src/index.js";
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

let isolated: IsolatedDatabase;
let held: ClientSession | undefined;
beforeEach(async () => {
  isolated = await isolatedDatabase();
  await migrate(isolated.db);
});
afterEach(async () => {
  if (held?.inTransaction()) await held.abortTransaction();
  await held?.endSession();
  held = undefined;
  await isolated.dispose();
});

/** Another session holding the order's lock in an open transaction, as a concurrent operation would. */
async function holdOrder(orderId: string): Promise<ClientSession> {
  held = isolated.client.startSession();
  held.startTransaction({ readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
  const id = `order:${createHash("sha256").update(orderId).digest("hex")}`;
  await isolated.db
    .collection<{ _id: string; n: number }>("pagaqr_locks")
    .updateOne({ _id: id }, { $inc: { n: 1 } }, { upsert: true, session: held });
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

async function issued(orderId: string): Promise<AttemptId> {
  const persistence = createMongoPersistence(isolated.db);
  const reserved = await persistence.reserveCharge({
    snapshot: snapshot(orderId),
    channel: "qr",
    expiresAt,
    now,
  });
  if (!reserved.reserved) throw new Error("not reserved");
  await persistence.recordChargeIssued({ attemptId: reserved.attempt.attemptId, chargeId: `chg-${orderId}` });
  return reserved.attempt.attemptId;
}

describe("exclusion", () => {
  test("lets only one of many sessions reserve the first attempt of a new order", async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        createMongoPersistence(isolated.db).reserveCharge({
          snapshot: snapshot("ord-race"),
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
    expect(await isolated.db.collection("pagaqr_attempts").countDocuments()).toBe(1);
  });

  test("waits for the order's lock even before the order has any attempt", async () => {
    const holder = await holdOrder("ord-wait");
    const reservation = createMongoPersistence(isolated.db).reserveCharge({
      snapshot: snapshot("ord-wait"),
      channel: "qr",
      expiresAt,
      now,
    });
    expect(await waits(reservation)).toBe(true);
    await holder.commitTransaction();
    await expect(reservation).resolves.toMatchObject({ reserved: true });
  });

  test("confirms only one of two orders that claim the same transaction at once", async () => {
    const [a, b] = [await issued("ord-a"), await issued("ord-b")];
    const persistence = createMongoPersistence(isolated.db);
    const results = await Promise.all([
      persistence.applyNotice({
        eventId: "evt-a",
        receivedAt: now,
        attemptId: a,
        decision: confirm("tx-shared"),
      }),
      persistence.applyNotice({
        eventId: "evt-b",
        receivedAt: now,
        attemptId: b,
        decision: confirm("tx-shared"),
      }),
    ]);
    expect(results.filter((result) => result === "confirmed")).toHaveLength(1);
    expect(await isolated.db.collection("pagaqr_confirmations").countDocuments()).toBe(1);
    expect(await isolated.db.collection("pagaqr_fulfillments").countDocuments()).toBe(1);
  });

  test("applies one notice id once when two sessions deliver it together", async () => {
    const attemptId = await issued("ord-twice");
    const notice = { eventId: "evt-twice", receivedAt: now, attemptId, decision: confirm("tx-twice") };
    const results = await Promise.all([
      createMongoPersistence(isolated.db).applyNotice(notice),
      createMongoPersistence(isolated.db).applyNotice(notice),
    ]);
    expect(results.sort()).toEqual(["confirmed", "duplicate"]);
    expect(await isolated.db.collection("pagaqr_events").countDocuments()).toBe(1);
  });

  test("lends each order to one of two consumers taking at once", async () => {
    const persistence = createMongoPersistence(isolated.db);
    for (const order of ["ord-f1", "ord-f2", "ord-f3", "ord-f4"]) {
      const attemptId = await issued(order);
      await persistence.applyNotice({
        eventId: `evt-${order}`,
        receivedAt: now,
        attemptId,
        decision: confirm(`tx-${order}`),
      });
    }
    const [first, second] = await Promise.all([
      persistence.takeFulfillmentOrders({ limit: 2, leaseMs: 60_000, now }),
      persistence.takeFulfillmentOrders({ limit: 2, leaseMs: 60_000, now }),
    ]);
    const lent = [...(first ?? []), ...(second ?? [])].map(({ orderId }) => orderId).sort();
    expect(lent).toEqual(["ord-f1", "ord-f2", "ord-f3", "ord-f4"]);
  });
});

describe("rollback", () => {
  test("undoes the notice, the transition, the confirmation and the fulfillment together", async () => {
    const persistence = createMongoPersistence(isolated.db);
    const attemptId = await issued("ord-r");
    // The last write of a confirmation, after its fulfillment, fails: the server refuses it.
    await isolated.db.command({
      collMod: "pagaqr_order_timeline",
      validator: { kind: { $ne: "payment_confirmed" } },
      validationAction: "error",
    });
    const notice = { eventId: "evt-r", receivedAt: now, attemptId, decision: confirm("tx-r") };
    await expect(persistence.applyNotice(notice)).rejects.toThrow(/validation/i);
    expect(await isolated.db.collection("pagaqr_fulfillments").countDocuments()).toBe(0);
    expect(await persistence.takeFulfillmentOrders({ limit: 10, leaseMs: 1_000, now })).toEqual([]);
    expect(await persistence.confirmedTransactionId("ord-r" as OrderId)).toBeNull();
    expect(await persistence.findAttempt({ attemptId })).toMatchObject({ state: "charge_issued" });
    expect(await isolated.db.collection("pagaqr_events").countDocuments()).toBe(0);
    expect((await persistence.getOrderTimeline("ord-r" as OrderId)).map(({ kind }) => kind)).toEqual([
      "attempt_reserved",
      "charge_issued",
    ]);
    await isolated.db.command({ collMod: "pagaqr_order_timeline", validator: {} });
    expect(await persistence.applyNotice(notice)).toBe("confirmed");
    expect(await persistence.applyNotice(notice)).toBe("duplicate");
    expect(await persistence.takeFulfillmentOrders({ limit: 10, leaseMs: 1_000, now })).toHaveLength(1);
  });
});
