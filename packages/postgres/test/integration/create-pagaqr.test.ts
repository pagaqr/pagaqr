import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import { centavosSinValidar, createSafeLogger, type OrderId, type OrderSnapshot } from "pagaqr";
import { createPagaqr, type CreatePagaqrDeps } from "pagaqr/app";
import { createNoticeVerifier } from "pagaqr/fetch";
import { createPeyGateway } from "pagaqr/pey";
import { afterEach, beforeEach, expect, test } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresPersistence, migrate } from "../../src/index.js";
import { fixtureStartup, MOCK_APPROVED_CLABE } from "./support/startup.js";

// The composition root: what a store builds once and calls for every payment.

const ORDER = "ord_create_pagaqr_000000" as OrderId;
const SECRET = "a-store-secret-that-is-long-enough-1234";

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

const silent = createSafeLogger(() => undefined);

function deps(overrides: Partial<CreatePagaqrDeps> = {}): CreatePagaqrDeps {
  const snapshot: OrderSnapshot = {
    orderId: ORDER,
    version: 1,
    total: centavosSinValidar(15000),
    cancelled: false,
  };
  return {
    startup: fixtureStartup(mock),
    config: {
      environment: "test",
      gatewayBaseUrl: mock.baseUrl,
      webhookSecrets: [mock.webhookSecret],
      bankAccountId: mock.bankAccountId,
      approvedClabe: MOCK_APPROVED_CLABE,
      pushExpirationSeconds: 600,
      qrExpirationSeconds: 600,
    },
    verifyNotice: createNoticeVerifier([mock.webhookSecret]),
    gateway: createPeyGateway({
      baseUrl: mock.baseUrl,
      apiKey: mock.apiKey,
      bankAccountId: mock.bankAccountId,
    }),
    persistence: createPostgresPersistence(db.pool),
    orders: { getOrderSnapshot: (id) => Promise.resolve(id === ORDER ? snapshot : undefined) },
    store: { bankAccountId: mock.bankAccountId, apiKeyId: mock.apiKeyId },
    clock: { now: () => new Date() },
    logger: silent,
    phoneKeySecret: SECRET,
    ...overrides,
  };
}

async function issuedQr(d: CreatePagaqrDeps) {
  const now = new Date();
  const reserved = await d.persistence.reserveCharge({
    snapshot: { orderId: ORDER, version: 1, total: centavosSinValidar(15000), cancelled: false },
    channel: "qr",
    expiresAt: new Date(now.getTime() + 600_000),
    now,
  });
  if (!reserved.reserved) throw new Error("not reserved");
  const charge = await d.gateway.createQrCharge({
    amount: centavosSinValidar(15000),
    reference: reserved.attempt.attemptId,
    expiresInSeconds: 600,
  });
  if (charge.kind !== "created") throw new Error("charge not created");
  await d.persistence.recordChargeIssued({
    attemptId: reserved.attempt.attemptId,
    chargeId: charge.chargeId,
  });
  return charge.chargeId;
}

test("reads the order status from storage only", async () => {
  const d = deps();
  const pagaqr = await createPagaqr(d);
  expect(await pagaqr.getOrderStatus(ORDER)).toEqual({ state: "pending" });
  const chargeId = await issuedQr(d);
  const before = mock.requests().length;
  for (let i = 0; i < 100; i++) {
    expect(await pagaqr.getOrderStatus(ORDER)).toEqual({ state: "charge_issued", channel: "qr" });
  }
  expect(mock.requests().length).toBe(before);

  const { transactionId } = mock.pay(chargeId);
  const notice = await mock.prepareWebhook(transactionId);
  await pagaqr.handlePaymentNotice({
    rawBody: new TextEncoder().encode(notice.body),
    headers: notice.headers,
  });
  const afterNotice = mock.requests().length;
  expect(await pagaqr.getOrderStatus(ORDER)).toEqual({ state: "paid" });
  expect(mock.requests().length).toBe(afterNotice);
});

test("refuses options it cannot enforce", async () => {
  await expect(createPagaqr(deps({ phoneKeySecret: "" }))).rejects.toThrow(/phone key secret/);
  await expect(createPagaqr(deps({ phoneKeySecret: "too-short" }))).rejects.toThrow(/phone key secret/);
  await expect(createPagaqr(deps({ limits: { push: { max: 0, windowMs: 600_000 } } }))).rejects.toThrow(
    /limit/,
  );
  await expect(createPagaqr(deps({ limits: { store: { max: 10, windowMs: 0 } } }))).rejects.toThrow(/limit/);
  await expect(createPagaqr(deps())).resolves.toHaveProperty("startCharge", expect.any(Function));
});

test("handles a payment notice through the full notice path", async () => {
  const d = deps();
  const pagaqr = await createPagaqr(d);
  const chargeId = await issuedQr(d);
  const { transactionId } = mock.pay(chargeId);
  const notice = await mock.prepareWebhook(transactionId);
  const answer = await pagaqr.handlePaymentNotice({
    rawBody: new TextEncoder().encode(notice.body),
    headers: notice.headers,
  });
  expect(answer).toMatchObject({ status: 200, decision: { kind: "confirm" } });
  expect(await d.persistence.confirmedTransactionId(ORDER)).toBe(transactionId);
});

test("lends an order to fulfil through the port until it is acknowledged", async () => {
  let at = Date.now();
  const pagaqr = await createPagaqr(deps({ clock: { now: () => new Date(at) } }));
  expect(await pagaqr.startCharge({ orderId: ORDER, channel: "qr" })).toMatchObject({ kind: "qr" });
  const issued = await db.pool.query<{ charge_id: string }>("SELECT charge_id FROM pagaqr_attempts");
  const { body, headers } = await mock.prepareWebhook(
    mock.pay(issued.rows[0]?.charge_id ?? "").transactionId,
  );
  expect(
    await pagaqr.handlePaymentNotice({ rawBody: new TextEncoder().encode(body), headers }),
  ).toMatchObject({
    status: 200,
  });
  expect(await pagaqr.takeOrdersToFulfill(10)).toHaveLength(1);
  // Never acknowledged: lent for five minutes, then handed out again.
  at += 5 * 60_000 - 1;
  expect(await pagaqr.takeOrdersToFulfill(10)).toEqual([]);
  at += 1;
  expect(await pagaqr.takeOrdersToFulfill(10)).toHaveLength(1);
  const acknowledgedAt = new Date(at);
  const readAcknowledgement = async () =>
    (
      await db.pool.query<{ acknowledged_at: Date }>(
        "SELECT acknowledged_at FROM pagaqr_fulfillments WHERE order_id = $1",
        [ORDER],
      )
    ).rows[0]?.acknowledged_at;
  await pagaqr.acknowledgeFulfilled(ORDER);
  expect(await readAcknowledgement()).toEqual(acknowledgedAt);
  at += 60 * 60_000;
  await pagaqr.acknowledgeFulfilled(ORDER);
  expect(await readAcknowledgement()).toEqual(acknowledgedAt);
  expect(await pagaqr.takeOrdersToFulfill(10)).toEqual([]);
});

test("uses the original gateway account after its options change", async () => {
  const options = { baseUrl: mock.baseUrl, apiKey: mock.apiKey, bankAccountId: mock.bankAccountId };
  const pagaqr = await createPagaqr(deps({ gateway: createPeyGateway(options) }));
  const otherAccount = "01ARZ3NDEKTSV4RRFFQ69G5FAZ";
  mock.prepareAccount(otherAccount);
  options.bankAccountId = otherAccount;
  const charge = await pagaqr.startCharge({ orderId: ORDER, channel: "qr" });
  expect(charge).toMatchObject({ kind: "qr" });
  if (charge.kind !== "qr") throw new Error("Expected a QR charge");
  const notice = await mock.prepareWebhook(mock.pay(charge.chargeId).transactionId);
  expect(JSON.parse(notice.body) as unknown).toMatchObject({ bankAccountId: mock.bankAccountId });
});

test("uses the original store account after its options change", async () => {
  const store = { bankAccountId: mock.bankAccountId, apiKeyId: mock.apiKeyId };
  const d = deps({ store });
  const pagaqr = await createPagaqr(d);
  store.bankAccountId = "01ARZ3NDEKTSV4RRFFQ69G5FAZ";
  store.apiKeyId = "different-fixture-key-id";
  const charge = await pagaqr.startCharge({ orderId: ORDER, channel: "qr" });
  expect(charge).toMatchObject({ kind: "qr" });
  if (charge.kind !== "qr") throw new Error("Expected a QR charge");
  const { transactionId } = mock.pay(charge.chargeId);
  const notice = await mock.prepareWebhook(transactionId);
  expect(
    await pagaqr.handlePaymentNotice({
      rawBody: new TextEncoder().encode(notice.body),
      headers: notice.headers,
    }),
  ).toMatchObject({
    status: 200,
    decision: { kind: "confirm", transactionId },
  });
  expect(await d.persistence.confirmedTransactionId(ORDER)).toBe(transactionId);
});
