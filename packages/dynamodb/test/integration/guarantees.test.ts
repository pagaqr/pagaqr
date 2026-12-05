import { type DynamoDBClient, GetItemCommand, QueryCommand } from "@aws-sdk/client-dynamodb";
import type { Centavos, OrderId, OrderSnapshot, PersistencePort, SettlingDecision } from "pagaqr";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createDynamoPersistence } from "../../src/index.js";
import { type IsolatedTable, isolatedTable, localClient } from "./support/table.js";

const now = new Date("2026-12-02T12:00:00Z");
const minutes = (n: number) => n * 60_000;
const snapshot = (orderId: string, version = 1): OrderSnapshot => ({
  orderId: orderId as OrderId,
  version,
  total: 15_000 as Centavos,
  cancelled: false,
});
const confirm = (transactionId: string): SettlingDecision => ({
  kind: "confirm",
  transactionId,
  amount: 15_000 as Centavos,
  alerts: [],
});
const reserveAt = (port: PersistencePort, orderId: string, at: Date, version = 1) =>
  port.reserveCharge({
    snapshot: snapshot(orderId, version),
    channel: "qr",
    expiresAt: new Date(at.getTime() + minutes(10)),
    now: at,
  });

let table: IsolatedTable;
const clients: DynamoDBClient[] = [];
beforeEach(async () => {
  table = await isolatedTable();
}, 60_000);
afterEach(async () => {
  for (const client of clients.splice(0)) client.destroy();
  await table.dispose();
});

/** A port over a client of its own, as another instance of the store would have. */
function instance(client: DynamoDBClient = localClient(), pageSize?: number): PersistencePort {
  clients.push(client);
  return createDynamoPersistence({
    client,
    tableName: table.name,
    ...(pageSize === undefined ? {} : { pageSize }),
  });
}

/**
 * A client whose index reads can be frozen: while frozen, a query of the index answers what it
 * answered last time, as a secondary index that has not caught up with the table yet would.
 */
function laggingIndex(): { client: DynamoDBClient; freeze(): void } {
  const client = localClient();
  const answers = new Map<string, unknown>();
  let frozen = false;
  const send = client.send.bind(client) as (command: unknown) => Promise<unknown>;
  (client as unknown as { send: typeof send }).send = async (command: unknown) => {
    if (!(command instanceof QueryCommand) || command.input.IndexName === undefined) return send(command);
    const question = JSON.stringify([
      command.input.ExpressionAttributeValues,
      command.input.ExclusiveStartKey,
    ]);
    if (frozen && answers.has(question)) return answers.get(question);
    const answer = await send(command);
    answers.set(question, answer);
    return answer;
  };
  return { client, freeze: () => (frozen = true) };
}

test("two instances reserving the same order at once: exactly one wins", async () => {
  const [a, b] = [instance(), instance()];
  for (let round = 0; round < 5; round++) {
    const orderId = `race-${String(round)}`;
    const results = await Promise.all([reserveAt(a, orderId, now), reserveAt(b, orderId, now)]);
    expect(results.filter((result) => result.reserved)).toHaveLength(1);
    expect(results.filter((result) => !result.reserved)).toEqual([
      { reserved: false, reason: "active_attempt" },
    ]);
    const kinds = (await a.getOrderTimeline(orderId as OrderId)).map(({ kind }) => kind);
    expect(kinds).toEqual(["attempt_reserved"]);
  }
});

test("two instances confirming the same order with two payments: one confirms, one is an incident", async () => {
  const [a, b] = [instance(), instance()];
  const reserved = await reserveAt(a, "pay-race", now);
  if (!reserved.reserved) throw new Error("not reserved");
  const { attemptId } = reserved.attempt;
  await a.recordChargeIssued({ attemptId, chargeId: "chg-race" });
  const results = await Promise.all([
    a.applyNotice({ eventId: "evt-a", receivedAt: now, attemptId, decision: confirm("tx-a") }),
    b.applyNotice({ eventId: "evt-b", receivedAt: now, attemptId, decision: confirm("tx-b") }),
  ]);
  expect([...results].sort()).toEqual(["confirmed", "duplicate_payment"]);
  expect(await a.listIncidents({ limit: 10 })).toHaveLength(1);
  expect(await a.takeFulfillmentOrders({ limit: 10, leaseMs: 1_000, now })).toHaveLength(1);
});

test("an expired attempt still present in the table is judged by the caller's clock", async () => {
  const port = instance();
  const first = await reserveAt(port, "expired-present", now);
  if (!first.reserved) throw new Error("not reserved");
  const expiry = first.attempt.expiresAt;
  // One millisecond before its expiry the attempt still blocks, however old it is by the real clock.
  expect(await reserveAt(port, "expired-present", new Date(expiry.getTime() - 1))).toEqual({
    reserved: false,
    reason: "active_attempt",
  });
  expect(await port.findAttempt({ attemptId: first.attempt.attemptId })).toMatchObject({ state: "pending" });
  expect(await reserveAt(port, "expired-present", expiry)).toMatchObject({ reserved: true });
  expect(await port.findAttempt({ attemptId: first.attempt.attemptId })).toMatchObject({ state: "expired" });
});

test("a push window whose cleanup time has passed still counts by the caller's clock", async () => {
  const port = instance();
  // Years ago by the real clock: the item's cleanup time is long gone, but it is still there.
  const past = new Date("2020-01-01T00:00:00Z");
  const push = (orderId: string, at: Date) =>
    port.reserveCharge({
      snapshot: snapshot(orderId),
      channel: "push",
      phoneKey: "phone-old",
      pushLimit: { max: 1, windowMs: minutes(10) },
      expiresAt: new Date(at.getTime() + minutes(10)),
      now: at,
    });
  expect(await push("old-1", past)).toMatchObject({ reserved: true });
  const window = await table.client.send(
    new GetItemCommand({
      TableName: table.name,
      Key: { pk: { S: "W#P#phone-old" }, sk: { S: "W" } },
      ConsistentRead: true,
    }),
  );
  expect(Number(window.Item?.["expiresAtEpoch"]?.N) * 1000).toBeLessThan(Date.now());
  expect(await push("old-2", new Date(past.getTime() + minutes(10) - 1))).toEqual({
    reserved: false,
    reason: "push_limit",
  });
  expect(await push("old-3", new Date(past.getTime() + minutes(10)))).toMatchObject({ reserved: true });
});

test("a lagging index never hands out a resolved incident or an acknowledged order", async () => {
  const lagging = laggingIndex();
  const port = instance(lagging.client);
  for (const tx of ["tx-lag-1", "tx-lag-2"]) {
    await port.recordNotice({
      eventId: `evt-${tx}`,
      receivedAt: now,
      incident: { reason: "unknown_attempt", transactionId: tx },
    });
  }
  const reserved = await reserveAt(port, "lag-order", now);
  if (!reserved.reserved) throw new Error("not reserved");
  await port.recordChargeIssued({ attemptId: reserved.attempt.attemptId, chargeId: "chg-lag" });
  expect(await port.listAttemptsToReconcile({ now, graceMs: minutes(30) })).toHaveLength(1);
  await port.applyNotice({
    eventId: "evt-lag",
    receivedAt: now,
    attemptId: reserved.attempt.attemptId,
    decision: confirm("tx-lag-paid"),
  });
  const [first] = await port.listIncidents({ limit: 10 });
  expect(await port.takeFulfillmentOrders({ limit: 10, leaseMs: 1_000, now })).toHaveLength(1);
  if (!first) throw new Error("an incident expected");
  await port.resolveIncident({ incidentId: first.incidentId, now });
  await port.acknowledgeFulfillment({ orderId: "lag-order" as OrderId, now });
  lagging.freeze();
  expect((await port.listIncidents({ limit: 10 })).map(({ transactionId }) => transactionId)).toEqual([
    "tx-lag-2",
  ]);
  expect(
    await port.takeFulfillmentOrders({
      limit: 10,
      leaseMs: 1_000,
      now: new Date(now.getTime() + minutes(5)),
    }),
  ).toEqual([]);
  // The paid attempt left the reconciliation listing, even if the frozen index still names it.
  expect(await port.listAttemptsToReconcile({ now, graceMs: minutes(30) })).toEqual([]);
});

test("follows every page of a listing to its end", async () => {
  const port = instance(localClient(), 1);
  const issued: string[] = [];
  for (let n = 0; n < 7; n++) {
    const reserved = await reserveAt(port, `page-${String(n)}`, new Date(now.getTime() + n));
    if (!reserved.reserved) throw new Error("not reserved");
    await port.recordChargeIssued({
      attemptId: reserved.attempt.attemptId,
      chargeId: `chg-page-${String(n)}`,
    });
    issued.push(reserved.attempt.attemptId);
    await port.recordNotice({
      eventId: `evt-page-${String(n)}`,
      receivedAt: now,
      incident: { reason: "unknown_attempt", transactionId: `tx-page-${String(n)}` },
    });
  }
  const listed = await port.listAttemptsToReconcile({ now, graceMs: minutes(30) });
  expect(listed.map(({ attemptId }) => attemptId)).toEqual(issued);
  const incidents = await port.listIncidents({ limit: 100 });
  expect(incidents.map(({ transactionId }) => transactionId)).toEqual(
    Array.from({ length: 7 }, (_, n) => `tx-page-${String(n)}`),
  );
  expect(await port.listIncidents({ limit: 3 })).toHaveLength(3);
  // The timeline of one order is a partition read in pages as well.
  const timeline = await port.getOrderTimeline("page-0" as OrderId);
  expect(timeline.map(({ kind }) => kind)).toEqual(["attempt_reserved", "charge_issued"]);
});

test("every write that touches an order is conditioned on the revision of its head", async () => {
  const port = instance();
  const reserved = await reserveAt(port, "head-order", now);
  if (!reserved.reserved) throw new Error("not reserved");
  const head = async () =>
    (
      await table.client.send(
        new GetItemCommand({
          TableName: table.name,
          Key: { pk: { S: "O#head-order" }, sk: { S: "HEAD" } },
          ConsistentRead: true,
        }),
      )
    ).Item;
  expect(await head()).toMatchObject({ rev: { N: "1" }, active: { S: reserved.attempt.attemptId } });
  await port.recordChargeUncertain({ attemptId: reserved.attempt.attemptId });
  expect(await head()).toMatchObject({ rev: { N: "2" } });
});

test("refuses an endpoint that is not DynamoDB Local on this machine", async () => {
  const { assertTestEndpoint } = await import("./support/table.js");
  expect(() => assertTestEndpoint("https://dynamodb.us-east-1.amazonaws.com")).toThrow();
  expect(() => assertTestEndpoint("http://10.0.0.5:8000")).toThrow(/local/);
  expect(() => assertTestEndpoint(undefined)).toThrow(/PAGAQR_TEST_DYNAMODB_ENDPOINT/);
  expect(assertTestEndpoint("http://127.0.0.1:8000").port).toBe("8000");
});
