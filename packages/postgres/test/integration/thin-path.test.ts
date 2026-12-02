import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import { createSafeLogger, centavos, type Centavos, type OrderId, type OrderSnapshot } from "pagaqr";
import { createNoticeHandler } from "pagaqr/app";
import { createNoticeVerifier } from "pagaqr/fetch";
import { createPeyGateway } from "pagaqr/pey";
import { afterEach, beforeEach, expect, test } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresPersistence, migrate } from "../../src/index.js";

const ORDER = "ord_thin_path_0000000000" as OrderId;
const money = (n: number): Centavos => {
  const result = centavos(n);
  if (!result.ok) throw new Error("bad amount");
  return result.value;
};

let db: IsolatedDatabase;
let mock: PeyMock;

beforeEach(async () => {
  db = await isolatedDatabase();
  await migrate(db.pool);
  mock = await startPeyMock();
});

afterEach(async () => {
  await mock.close();
  await db.dispose();
});

async function arrange(orderTotal: number) {
  const persistence = createPostgresPersistence(db.pool);
  const gateway = createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
  });
  const snapshot: OrderSnapshot = { orderId: ORDER, version: 1, total: money(orderTotal), cancelled: false };
  const reserved = await persistence.reserveCharge({
    snapshot,
    channel: "qr",
    expiresAt: new Date(Date.now() + 600_000),
    now: new Date(),
  });
  if (!reserved.reserved) throw new Error("not reserved");
  const charge = await gateway.createQrCharge({
    amount: money(15000),
    reference: "1",
    expiresInSeconds: 600,
  });
  if (charge.kind !== "created") throw new Error("charge not created");
  await persistence.recordChargeIssued({ attemptId: reserved.attempt.attemptId, chargeId: charge.chargeId });
  const handler = createNoticeHandler({
    logger: createSafeLogger(() => undefined),
    verifyNotice: createNoticeVerifier([mock.webhookSecret]),
    gateway,
    persistence,
    orders: { getOrderSnapshot: (id) => Promise.resolve(id === ORDER ? snapshot : undefined) },
    store: { bankAccountId: mock.bankAccountId, apiKeyId: mock.apiKeyId },
    clock: { now: () => new Date() },
  });
  return { handler, chargeId: charge.chargeId };
}

async function confirmations(): Promise<number> {
  const r = await db.pool.query<{ n: number }>("SELECT count(*)::int AS n FROM pagaqr_confirmations");
  return r.rows[0]?.n ?? -1;
}

const count = async (table: string) =>
  (await db.pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]?.n;

test("confirms only with the authenticated query", async () => {
  const { handler, chargeId } = await arrange(15000);
  const { transactionId } = mock.pay(chargeId);
  mock.script("GET", `/transaction/${transactionId}`, [{ kind: "respond", status: 404 }]);
  const notice = await mock.prepareWebhook(transactionId);
  const response = await handler({ rawBody: new TextEncoder().encode(notice.body), headers: notice.headers });
  expect(response).toMatchObject({ status: 200, decision: { kind: "pending" } });
  expect(await count("pagaqr_confirmations")).toBe(0);
});

test("never confirms a cancelled order", async () => {
  const { chargeId } = await arrange(15000);
  const persistence = createPostgresPersistence(db.pool);
  const gateway = createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
  });
  const cancelled = { orderId: ORDER, version: 1, total: money(15000), cancelled: true };
  const handler = createNoticeHandler({
    logger: createSafeLogger(() => undefined),
    verifyNotice: createNoticeVerifier([mock.webhookSecret]),
    gateway,
    persistence,
    orders: { getOrderSnapshot: () => Promise.resolve(cancelled) },
    store: { bankAccountId: mock.bankAccountId, apiKeyId: mock.apiKeyId },
    clock: { now: () => new Date() },
  });
  const notice = await mock.prepareWebhook(mock.pay(chargeId).transactionId);
  const response = await handler({ rawBody: new TextEncoder().encode(notice.body), headers: notice.headers });
  expect(response).toMatchObject({ status: 200, decision: { kind: "incident" } });
  expect(await count("pagaqr_confirmations")).toBe(0);
});

test("records a short payment as an incident without confirming", async () => {
  const { handler, chargeId } = await arrange(15000);
  const { transactionId } = mock.pay(chargeId, 10_000n);
  const notice = await mock.prepareWebhook(transactionId);
  const response = await handler({ rawBody: new TextEncoder().encode(notice.body), headers: notice.headers });
  expect(response).toMatchObject({ status: 200, decision: { kind: "incident", reason: "amount_short" } });
  expect(await count("pagaqr_incidents")).toBe(1);
  expect(await count("pagaqr_confirmations")).toBe(0);
});

test("answers 503 when the database fails mid-transaction, and the retry confirms", async () => {
  const { handler, chargeId } = await arrange(15000);
  // The database itself fails the first confirmation insert. A sequence is not transactional, so
  // the rollback of the failed transaction does not reset it, and the retry goes through.
  await db.pool.query(`
    CREATE SEQUENCE fail_once;
    CREATE FUNCTION fail_first_confirmation() RETURNS trigger AS $$
    BEGIN
      IF nextval('fail_once') = 1 THEN RAISE EXCEPTION 'connection lost'; END IF;
      RETURN NEW;
    END $$ LANGUAGE plpgsql;
    CREATE TRIGGER fail_first_confirmation BEFORE INSERT ON pagaqr_confirmations
      FOR EACH ROW EXECUTE FUNCTION fail_first_confirmation();
  `);
  const notice = await mock.prepareWebhook(mock.pay(chargeId).transactionId);
  const request = { rawBody: new TextEncoder().encode(notice.body), headers: notice.headers };
  expect((await handler(request)).status).toBe(503);
  expect(await count("pagaqr_confirmations")).toBe(0);
  expect(await count("pagaqr_events")).toBe(0);
  expect((await handler(request)).status).toBe(200);
  expect(await count("pagaqr_confirmations")).toBe(1);
});

test("answers 401 to a bad signature without touching the database", async () => {
  const { chargeId } = await arrange(15000);
  const persistence = createPostgresPersistence(db.pool);
  const calls: string[] = [];
  const spied = new Proxy(persistence, {
    get: (target, key: string, receiver: unknown) => {
      calls.push(key);
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
  const gateway = createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
  });
  const handler = createNoticeHandler({
    logger: createSafeLogger(() => undefined),
    verifyNotice: createNoticeVerifier([mock.webhookSecret]),
    gateway,
    persistence: spied,
    orders: { getOrderSnapshot: () => Promise.resolve(undefined) },
    store: { bankAccountId: mock.bankAccountId, apiKeyId: mock.apiKeyId },
    clock: { now: () => new Date() },
  });
  const notice = await mock.prepareWebhook(mock.pay(chargeId).transactionId);
  const tampered = notice.body.replace('"amount":150.00', '"amount":150.01');
  expect(
    (await handler({ rawBody: new TextEncoder().encode(tampered), headers: notice.headers })).status,
  ).toBe(401);
  expect(calls).toEqual([]);
});

test("a signed notice of a paid QR confirms the order once", async () => {
  const { handler, chargeId } = await arrange(15000);
  const { transactionId } = mock.pay(chargeId);
  const notice = await mock.prepareWebhook(transactionId);
  const request = { rawBody: new TextEncoder().encode(notice.body), headers: notice.headers };

  expect((await handler(request)).status).toBe(200);
  expect(await confirmations()).toBe(1);
  expect((await handler(request)).status).toBe(200);
  expect(await confirmations()).toBe(1);
});
