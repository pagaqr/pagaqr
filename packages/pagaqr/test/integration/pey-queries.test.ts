import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createPeyGateway } from "../../src/adapters/pey/index.js";
import { centavosSinValidar } from "../../src/index.js";

let mock: PeyMock;
beforeEach(async () => {
  mock = await startPeyMock({ clock: () => 1_700_000_000_000 });
});
afterEach(async () => {
  await mock.close();
});

test("keeps the exact amount literal from the raw body", async () => {
  const gateway = createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
  });
  const charge = await gateway.createQrCharge({
    amount: centavosSinValidar(15000),
    reference: "1",
    expiresInSeconds: 600,
  });
  if (charge.kind !== "created") throw new Error("charge not created");
  const { transactionId } = mock.pay(charge.chargeId);

  const transaction = await gateway.getTransaction(transactionId);
  expect(transaction).toMatchObject({
    transactionId,
    status: "PAID",
    paymentMethod: "CODI",
    payableType: "API_CODI_QR",
    currency: "MXN",
    amount: "150.00",
    base: "150.00",
    tip: "0",
    fee: "0",
    applicationFee: "0",
    chargeId: charge.chargeId,
  });
  expect(transaction?.paidAt?.getTime()).toBe(1_700_000_000_000);
});

test("never turns a failed or malformed query into evidence", async () => {
  const gateway = createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
  });
  mock.script("GET", "/transaction/tx-x", [
    { kind: "respond", status: 500 },
    { kind: "raw-response", status: 200, body: "{ broken" },
    {
      kind: "raw-response",
      status: 200,
      body: '{"id":"tx-x","status":"PENDING","paymentMethod":"CODI","payableType":"API_CODI_QR","currency":"MXN","amount":150.00}',
    },
  ]);
  await expect(gateway.getTransaction("tx-x")).resolves.toBeUndefined();
  await expect(gateway.getTransaction("tx-x")).resolves.toBeUndefined();
  // A transaction that never carried a concept has no reference, not an empty one.
  expect(await gateway.getTransaction("tx-x")).not.toHaveProperty("reference");
});

test("reports the transaction id the body carries, not the one requested", async () => {
  const gateway = createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
  });
  const charge = await gateway.createQrCharge({
    amount: centavosSinValidar(15000),
    reference: "1",
    expiresInSeconds: 600,
  });
  if (charge.kind !== "created") throw new Error("charge not created");
  const { transactionId } = mock.pay(charge.chargeId);
  const answered = await (
    await fetch(`${mock.baseUrl}/transaction/${transactionId}`, {
      headers: { authorization: `Bearer ${mock.apiKey}` },
    })
  ).text();
  mock.script("GET", "/transaction/tx-asked", [{ kind: "raw-response", status: 200, body: answered }]);
  expect((await gateway.getTransaction("tx-asked"))?.transactionId).toBe(transactionId);
});

test("reports no transaction when pey does not know it", async () => {
  const gateway = createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
  });
  expect(await gateway.getTransaction("01J0000000000000000000000Z")).toBeUndefined();
});

// Breaks with: reading the amount as a parsed number and writing it back as text.
test("reads exact evidence and never turns a failure into a payment", async () => {
  const gateway = createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
  });
  const charge = await gateway.createQrCharge({
    amount: centavosSinValidar(15000),
    reference: "1",
    expiresInSeconds: 600,
  });
  if (charge.kind !== "created") throw new Error("charge not created");
  const ids: string[] = [];
  for (let i = 0; i < 81; i++) ids.push(mock.pay(charge.chargeId).transactionId);

  const first = await gateway.listAccountTransactions({ bankAccountId: mock.bankAccountId });
  expect(first?.items).toHaveLength(80);
  expect(first?.items[0]).toMatchObject({
    bankAccountId: mock.bankAccountId,
    chargeId: charge.chargeId,
    amount: "150.00",
  });
  expect(first?.nextCursor).toEqual(expect.any(String));
  const second = await gateway.listAccountTransactions({
    bankAccountId: mock.bankAccountId,
    cursor: first?.nextCursor ?? "",
  });
  expect(second?.items).toHaveLength(1);
  expect(second?.nextCursor).toBeNull();

  expect(await gateway.getBankAccount(mock.bankAccountId)).toEqual({
    clabe: "000000000000000000",
    active: true,
  });

  const id = ids[0] ?? "";
  const body = await (
    await fetch(`${mock.baseUrl}/transaction/${id}`, { headers: { authorization: `Bearer ${mock.apiKey}` } })
  ).text();
  mock.script("GET", `/transaction/${id}`, [
    { kind: "raw-response", status: 200, body: body.replace('"amount":150.00', '"amount":"150.00"') },
  ]);
  expect(await gateway.getTransaction(id)).toBeUndefined();
});

test("never turns a malformed listing or account into evidence", async () => {
  const gateway = createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
  });
  const listing = `/transaction/bank-account/${mock.bankAccountId}`;
  mock.script("GET", listing, [
    { kind: "raw-response", status: 200, body: '{"items":"x","nextToken":null}' },
    { kind: "raw-response", status: 200, body: '{"items":[{"id":"t"}],"nextToken":null}' },
  ]);
  expect(await gateway.listAccountTransactions({ bankAccountId: mock.bankAccountId })).toBeUndefined();
  expect(await gateway.listAccountTransactions({ bankAccountId: mock.bankAccountId })).toBeUndefined();
  mock.script("GET", `/bank-account/${mock.bankAccountId}`, [
    { kind: "raw-response", status: 200, body: "{}" },
  ]);
  expect(await gateway.getBankAccount(mock.bankAccountId)).toBeUndefined();
});

test("gives no account evidence on 404, 5xx, or an authorization failure", async () => {
  const gateway = createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
  });
  expect(await gateway.getBankAccount("not-registered-with-this-key")).toBeUndefined();
  mock.script("GET", `/bank-account/${mock.bankAccountId}`, [
    { kind: "respond", status: 500 },
    { kind: "respond", status: 401 },
  ]);
  expect(await gateway.getBankAccount(mock.bankAccountId)).toBeUndefined();
  expect(await gateway.getBankAccount(mock.bankAccountId)).toBeUndefined();
});

test("gives no evidence when the query never answers", async () => {
  // A server that holds the connection open: only the adapter's own time limit ends the wait.
  const hanging: typeof fetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        reject(new Error("aborted"));
      });
    });
  const gateway = createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
    fetch: hanging,
    timeoutMs: 50,
  });
  const outcome = await Promise.race([
    gateway.getTransaction("tx-hangs"),
    new Promise((resolve) => setTimeout(() => resolve("still waiting"), 2_000)),
  ]);
  expect(outcome).toBeUndefined();
});
