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
    { kind: "raw-response", status: 201, body: "not json" },
  ]);
  expect(await charge()).toEqual({ kind: "uncertain" });
  expect(await charge()).toEqual({ kind: "uncertain" });
  expect(await charge()).toEqual({ kind: "rejected", status: 400 });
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
