import { loadPinnedPeyOpenApi } from "@pagaqr/check";
import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createPeyGateway } from "../../src/adapters/pey/index.js";
import { centavosSinValidar } from "../../src/index.js";

let mock: PeyMock;
beforeEach(async () => {
  mock = await startPeyMock();
});
afterEach(async () => {
  await mock.close();
});

const gatewayFor = (m: PeyMock) =>
  createPeyGateway({ baseUrl: m.baseUrl, apiKey: m.apiKey, bankAccountId: m.bankAccountId });

test("creates a QR charge with the exact amount literal", async () => {
  const charge = await gatewayFor(mock).createQrCharge({
    amount: centavosSinValidar(15000),
    reference: "1",
    expiresInSeconds: 600,
  });
  expect(charge).toMatchObject({ kind: "created" });
  if (charge.kind !== "created") return;
  expect(charge.chargeId).toMatch(/\S/);
  expect(charge.qrString).toContain(charge.chargeId);
  const sent = mock.requests().at(-1);
  expect(sent).toMatchObject({ method: "POST", path: "/codi/qr", amountLiteral: "150.00" });
});

test("treats a server error or a rate limit as uncertain and a bad request as rejected", async () => {
  const gateway = gatewayFor(mock);
  const charge = () =>
    gateway.createQrCharge({ amount: centavosSinValidar(15000), reference: "3", expiresInSeconds: 600 });
  mock.script("POST", "/codi/qr", [
    { kind: "respond", status: 500 },
    { kind: "respond", status: 429 },
    { kind: "respond", status: 400 },
    { kind: "respond", status: 404 },
    { kind: "raw-response", status: 201, body: "not json" },
  ]);
  expect(await charge()).toEqual({ kind: "uncertain" });
  expect(await charge()).toEqual({ kind: "uncertain" });
  expect(await charge()).toEqual({ kind: "rejected", status: 400 });
  expect(await charge()).toEqual({ kind: "rejected", status: 404 });
  expect(await charge()).toEqual({ kind: "uncertain" });
});

test("sends one cent as 0.01", async () => {
  await gatewayFor(mock).createQrCharge({
    amount: centavosSinValidar(1),
    reference: "2",
    expiresInSeconds: 600,
  });
  expect(mock.requests().at(-1)?.amountLiteral).toBe("0.01");
});

// Breaks with: treating a timeout after creation as a definite rejection.
test("creates exact charges and tells a rejection from an uncertain answer", async () => {
  const contract = loadPinnedPeyOpenApi();
  const exchanges: Array<{ path: string; request: string; status: number; response: string }> = [];
  const recording: typeof fetch = async (input, init) => {
    const response = await fetch(input, init);
    const text = await response.clone().text();
    exchanges.push({
      path: new URL(input instanceof Request ? input.url : input instanceof URL ? input.href : input)
        .pathname,
      request: typeof init?.body === "string" ? init.body : "",
      status: response.status,
      response: text,
    });
    return response;
  };
  const gateway = createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
    fetch: recording,
  });
  const push = await gateway.createPushCharge({
    amount: centavosSinValidar(1),
    phone: "5511110000",
    reference: "4",
    expiresInSeconds: 360,
  });
  expect(push).toMatchObject({ kind: "created" });
  expect(mock.requests().at(-1)).toMatchObject({ path: "/codi/pn", amountLiteral: "0.01" });
  const qr = await gateway.createQrCharge({
    amount: centavosSinValidar(15000),
    reference: "5",
    expiresInSeconds: 600,
  });
  expect(qr).toMatchObject({ kind: "created" });
  for (const exchange of exchanges) {
    expect(contract.validateRequest("POST", exchange.path, exchange.request)).toMatchObject({ ok: true });
    expect(
      contract.validateResponse("POST", exchange.path, exchange.status, exchange.response),
    ).toMatchObject({
      ok: true,
    });
  }
  const before = mock.requests().length;
  expect(
    await gateway.createQrCharge({
      amount: centavosSinValidar(15000),
      reference: "6",
      expiresInSeconds: 359,
    }),
  ).toEqual({ kind: "rejected", status: 0 });
  expect(mock.requests().length).toBe(before);
  mock.script("POST", "/codi/qr", [{ kind: "hold-after-create" }]);
  const held = gatewayWithTimeout(200).createQrCharge({
    amount: centavosSinValidar(15000),
    reference: "7",
    expiresInSeconds: 600,
  });
  expect(await held).toEqual({ kind: "uncertain" });
});

function gatewayWithTimeout(ms: number) {
  return createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
    timeoutMs: ms,
  });
}

test("treats an accepted charge without its identifiers as uncertain", async () => {
  const gateway = gatewayFor(mock);
  mock.script("POST", "/codi/qr", [{ kind: "raw-response", status: 201, body: '{"qrString":"x"}' }]);
  mock.script("POST", "/codi/pn", [{ kind: "raw-response", status: 200, body: "{}" }]);
  expect(
    await gateway.createQrCharge({
      amount: centavosSinValidar(15000),
      reference: "8",
      expiresInSeconds: 600,
    }),
  ).toEqual({ kind: "uncertain" });
  expect(
    await gateway.createPushCharge({
      amount: centavosSinValidar(100),
      phone: "5511110000",
      reference: "9",
      expiresInSeconds: 600,
    }),
  ).toEqual({ kind: "uncertain" });
  mock.script("POST", "/codi/qr", [{ kind: "raw-response", status: 201, body: '{"id":"q1"}' }]);
  expect(
    await gateway.createQrCharge({
      amount: centavosSinValidar(15000),
      reference: "10",
      expiresInSeconds: 600,
    }),
  ).toEqual({ kind: "uncertain" });
});

// Breaks with: leaving numRef out, so pey fills in its default "0" for every charge.
test("sends a fresh seven-digit numeric reference with every charge", async () => {
  const bodies: string[] = [];
  const recording: typeof fetch = async (input, init) => {
    if (typeof init?.body === "string") bodies.push(init.body);
    return fetch(input, init);
  };
  const gateway = createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
    fetch: recording,
  });
  const charge = { amount: centavosSinValidar(1), reference: "8", expiresInSeconds: 600 };
  await gateway.createQrCharge(charge);
  await gateway.createQrCharge(charge);
  await gateway.createPushCharge({ ...charge, phone: "5511110000" });
  const numRefs = bodies.map((body) => (JSON.parse(body) as Record<string, unknown>)["numRef"]);
  expect(numRefs).toHaveLength(3);
  for (const numRef of numRefs) expect(numRef).toMatch(/^[1-9]\d{6}$/);
  expect(new Set(numRefs).size).toBeGreaterThan(1);
});

test("carries the attempt reference to the charge and back", async () => {
  const gateway = gatewayFor(mock);
  const charge = await gateway.createQrCharge({
    amount: centavosSinValidar(15000),
    reference: "intento-42",
    expiresInSeconds: 600,
  });
  if (charge.kind !== "created") throw new Error("charge not created");
  const { transactionId } = mock.pay(charge.chargeId);
  const transaction = await gateway.getTransaction(transactionId);
  expect(transaction?.reference).toBe("intento-42");
  expect(transaction?.chargeId).toBe(charge.chargeId);
});

test("treats an unexpected success status as uncertain", async () => {
  const gateway = gatewayFor(mock);
  mock.script("POST", "/codi/qr", [{ kind: "respond", status: 200 }]);
  expect(
    await gateway.createQrCharge({
      amount: centavosSinValidar(15000),
      reference: "11",
      expiresInSeconds: 600,
    }),
  ).toEqual({ kind: "uncertain" });
});

test("refuses an amount below one cent without calling", async () => {
  const gateway = gatewayFor(mock);
  const before = mock.requests().length;
  expect(
    await gateway.createQrCharge({ amount: centavosSinValidar(0), reference: "12", expiresInSeconds: 600 }),
  ).toEqual({ kind: "rejected", status: 0 });
  expect(mock.requests().length).toBe(before);
});
