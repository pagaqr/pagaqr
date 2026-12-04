import type { Centavos, OrderId, OrderSnapshot, SettlingDecision } from "pagaqr";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createMongoPersistence, grantApplicationAccount, migrate } from "../../src/index.js";
import { createAccount, dropAccount, type IsolatedDatabase, isolatedDatabase } from "./support/database.js";

const now = new Date("2026-12-02T12:00:00.123Z");
const snapshot = (orderId: string, total = 15_000): OrderSnapshot => ({
  orderId: orderId as OrderId,
  version: 1,
  total: total as Centavos,
  cancelled: false,
});
const confirm = (transactionId: string, amount = 15_000): SettlingDecision => ({
  kind: "confirm",
  transactionId,
  amount: amount as Centavos,
  alerts: [],
});
const codeOf = (error: unknown) => (error as { code?: number }).code;
const UNAUTHORIZED = 13;
const DUPLICATE_KEY = 11000;

let isolated: IsolatedDatabase;
beforeEach(async () => {
  isolated = await isolatedDatabase();
  await migrate(isolated.db);
});
afterEach(async () => {
  await isolated.dispose();
});

async function issued(persistence: ReturnType<typeof createMongoPersistence>, order: OrderSnapshot) {
  const reserved = await persistence.reserveCharge({
    snapshot: order,
    channel: "qr",
    expiresAt: new Date(now.getTime() + 600_000),
    now,
  });
  if (!reserved.reserved) throw new Error("not reserved");
  await persistence.recordChargeIssued({
    attemptId: reserved.attempt.attemptId,
    chargeId: `chg-${order.orderId}`,
  });
  return reserved.attempt.attemptId;
}

describe("schema", () => {
  test("keeps the confirmation one per order and per transaction in unique indexes", async () => {
    const unique = async (collection: string) =>
      (await isolated.db.collection(collection).indexes())
        .filter((index) => index.unique === true)
        .map((index) => Object.keys(index.key).join(","));
    expect(await unique("pagaqr_confirmations")).toEqual(["transactionId"]);
    expect(await unique("pagaqr_attempts")).toEqual(expect.arrayContaining(["activeOrderId", "chargeId"]));
    expect(await unique("pagaqr_incidents")).toEqual(["transactionId"]);
    expect(await unique("pagaqr_fulfillments")).toEqual(["transactionId"]);
    const persistence = createMongoPersistence(isolated.db);
    const attemptId = await issued(persistence, snapshot("ord-unique"));
    await persistence.applyNotice({
      eventId: "evt-u",
      receivedAt: now,
      attemptId,
      decision: confirm("tx-u"),
    });
    // Whatever the application code does, the database refuses a second confirmation of the order,
    // and a second order confirmed by the same transaction.
    const confirmations = isolated.db.collection<{
      _id: string;
      transactionId: string;
      attemptId: string;
      amount: number;
      confirmedAt: Date;
    }>("pagaqr_confirmations");
    const insert = (doc: { _id: string; transactionId: string }) =>
      confirmations.insertOne({ ...doc, attemptId, amount: 15_000, confirmedAt: now }).then(() => 0, codeOf);
    expect(await insert({ _id: "ord-unique", transactionId: "tx-other" })).toBe(DUPLICATE_KEY);
    expect(await insert({ _id: "ord-other", transactionId: "tx-u" })).toBe(DUPLICATE_KEY);
  });

  test("never expires a document by itself: no collection has a TTL index", async () => {
    const collections = await isolated.db.listCollections({}, { nameOnly: true }).toArray();
    expect(collections.map(({ name }) => name).sort()).toEqual([
      "pagaqr_attempts",
      "pagaqr_confirmations",
      "pagaqr_counters",
      "pagaqr_events",
      "pagaqr_fulfillments",
      "pagaqr_incident_resolutions",
      "pagaqr_incidents",
      "pagaqr_locks",
      "pagaqr_migrations",
      "pagaqr_order_timeline",
    ]);
    for (const { name } of collections) {
      for (const index of await isolated.db.collection(name).indexes())
        expect(index.expireAfterSeconds, `${name}.${String(index.name)}`).toBeUndefined();
    }
  });

  test("expires an attempt by the clock the store passes in, not by the server's", async () => {
    const persistence = createMongoPersistence(isolated.db);
    // Both instants are long gone by the server's clock; by the store's, the attempt is still live.
    const at = new Date("2020-01-01T00:00:00Z");
    const expiresAt = new Date(at.getTime() + 60_000);
    const order = snapshot("ord-clock");
    const first = await persistence.reserveCharge({ snapshot: order, channel: "qr", expiresAt, now: at });
    if (!first.reserved) throw new Error("not reserved");
    const again = { snapshot: order, channel: "qr" as const, expiresAt: new Date(at.getTime() + 120_000) };
    expect(await persistence.reserveCharge({ ...again, now: new Date(at.getTime() + 59_999) })).toEqual({
      reserved: false,
      reason: "active_attempt",
    });
    expect(await persistence.reserveCharge({ ...again, now: expiresAt })).toMatchObject({ reserved: true });
    expect(await persistence.findAttempt({ attemptId: first.attempt.attemptId })).toMatchObject({
      state: "expired",
    });
  });

  test("prepares an empty database and prepares it again without losing data", async () => {
    const persistence = createMongoPersistence(isolated.db);
    const attemptId = await issued(persistence, snapshot("ord-kept"));
    await migrate(isolated.db);
    await Promise.all([migrate(isolated.db), migrate(isolated.db)]);
    expect(await persistence.findAttempt({ attemptId })).toMatchObject({ state: "charge_issued" });
    expect(await isolated.db.collection("pagaqr_migrations").find().toArray()).toEqual([
      { _id: "001_initial", appliedAt: expect.any(Date) as Date },
    ]);
  });
});

describe("data", () => {
  test("round-trips cents and UTC instants exactly", async () => {
    const persistence = createMongoPersistence(isolated.db);
    const max = Number.MAX_SAFE_INTEGER;
    const expiresAt = new Date("2027-03-14T01:59:59.999Z");
    const at = new Date("2026-12-31T23:59:59.001Z");
    const reserved = await persistence.reserveCharge({
      snapshot: snapshot("ord-exact", max),
      channel: "qr",
      expiresAt,
      now: at,
    });
    if (!reserved.reserved) throw new Error("not reserved");
    expect(await persistence.findAttempt({ attemptId: reserved.attempt.attemptId })).toMatchObject({
      amount: max,
      expiresAt,
      createdAt: at,
    });
    const [entry] = await persistence.getOrderTimeline("ord-exact" as OrderId);
    expect(entry).toMatchObject({ occurredAt: at, amount: max });
  });

  test("keeps identifiers that differ only in case apart", async () => {
    const persistence = createMongoPersistence(isolated.db);
    const upper = await issued(persistence, snapshot("ord-Case"));
    const lower = await issued(persistence, snapshot("ord-case"));
    expect(upper).not.toBe(lower);
    const apply = (eventId: string, attemptId: typeof upper, tx: string) =>
      persistence.applyNotice({ eventId, receivedAt: now, attemptId, decision: confirm(tx) });
    expect(await apply("EVT-1", upper, "TX-1")).toBe("confirmed");
    expect(await apply("evt-1", lower, "tx-1")).toBe("confirmed");
    expect(await persistence.confirmedTransactionId("ord-Case" as OrderId)).toBe("TX-1");
    expect(await persistence.confirmedTransactionId("ord-case" as OrderId)).toBe("tx-1");
  });
});

describe("application account", () => {
  test("runs the payment and cannot administer the database nor rewrite its history", async () => {
    const { user, password } = await createAccount(isolated.db);
    const app = isolated.connect(user, password);
    try {
      await grantApplicationAccount(isolated.db, user);
      const db = app.db(isolated.name);
      const persistence = createMongoPersistence(db);
      const attemptId = await issued(persistence, snapshot("ord-app"));
      expect(
        await persistence.applyNotice({
          eventId: "evt-app",
          receivedAt: now,
          attemptId,
          decision: confirm("tx-app"),
        }),
      ).toBe("confirmed");
      const refused = (operation: Promise<unknown>) => operation.then(() => undefined, codeOf);
      const attempts = db.collection("pagaqr_attempts");
      const confirmations = db.collection("pagaqr_confirmations");
      const operations: [string, () => Promise<unknown>][] = [
        ["create a collection", () => db.createCollection("pagaqr_extra")],
        ["create an index", () => attempts.createIndex({ state: 1, amount: 1 })],
        ["drop a collection", () => confirmations.drop()],
        ["drop the database", () => db.dropDatabase()],
        ["delete a confirmation", () => confirmations.deleteMany({})],
        ["delete an attempt", () => attempts.deleteOne({ _id: attemptId as unknown as never })],
        ["rewrite a confirmation", () => confirmations.updateOne({}, { $set: { amount: 1 } })],
        [
          "rewrite the timeline",
          () => db.collection("pagaqr_order_timeline").updateMany({}, { $set: { kind: "charge_failed" } }),
        ],
        [
          "rewrite an incident",
          () => db.collection("pagaqr_incidents").updateMany({}, { $set: { reason: "x" } }),
        ],
        [
          "record a migration",
          () => db.collection("pagaqr_migrations").insertOne({ _id: "999_extra" as unknown as never }),
        ],
        ["change the validator", () => db.command({ collMod: "pagaqr_attempts", validator: {} })],
        ["grant itself a role", () => db.command({ grantRolesToUser: user, roles: ["dbOwner"] })],
      ];
      for (const [name, operation] of operations) expect(await refused(operation()), name).toBe(UNAUTHORIZED);
      await expect(grantApplicationAccount(isolated.db, "root")).rejects.toThrow(/plain lowercase name/);
    } finally {
      await app.close();
      await dropAccount(isolated.db, user);
    }
  });
});
