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
  ]);
  await expect(gateway.getTransaction("tx-x")).resolves.toBeUndefined();
  await expect(gateway.getTransaction("tx-x")).resolves.toBeUndefined();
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
