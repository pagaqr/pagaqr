import { startPeyMock } from "@pagaqr/check/pey-mock";
import { PagaqrStartupError } from "pagaqr/app";
import { expect, test } from "vitest";
import { installedDatabase } from "./database.mjs";
import * as shop from "./shop.mjs";

test("confirms the synthetic order once after two authenticated deliveries", async () => {
  const database = await installedDatabase();
  try {
    const { persistence, pool } = await database.application();
    const mock = await startPeyMock();
    try {
      expect(shop.mountShop).toBeTypeOf("function");
      const refusal = await shop.mountShop(persistence, mock, "111111111111111111").then(
        () => undefined,
        (error) => error,
      );
      expect(refusal).toBeInstanceOf(PagaqrStartupError);
      expect(refusal).toMatchObject({ codes: ["bank_account_clabe_mismatch"] });
      const { checkout, notice, orderId } = await shop.mountShop(persistence, mock);
      const charge = await checkout(
        new Request(shop.STORE_ORIGIN + "/checkout", {
          method: "POST",
          headers: { origin: shop.STORE_ORIGIN, "content-type": "application/json" },
          body: JSON.stringify({ orderId, orderVersion: 1, channel: "qr" }),
        }),
      );
      expect(charge.status).toBe(201);
      expect(await charge.json()).toMatchObject({ kind: "qr" });
      const { rows: attempts } = await pool.query(
        "SELECT attempt_id, charge_id FROM pagaqr_attempts WHERE order_id = $1",
        [orderId],
      );
      expect(attempts).toHaveLength(1);
      const [{ attempt_id: attemptId, charge_id: chargeId }] = attempts;
      expect(attemptId).toBeTruthy();
      expect(chargeId).toBeTruthy();
      const { transactionId } = mock.pay(chargeId);
      const envelope = await mock.prepareWebhook(transactionId);
      expect(JSON.parse(envelope.body).concept).toBe(attemptId);
      const request = () =>
        new Request(shop.STORE_ORIGIN + "/webhook", {
          method: "POST",
          headers: envelope.headers,
          body: envelope.body,
        });
      expect((await notice(request())).status).toBe(200);
      expect((await notice(request())).status).toBe(200);
      const { rows } = await pool.query(
        "SELECT order_id, transaction_id, amount::int FROM pagaqr_confirmations",
      );
      expect(rows).toEqual([{ order_id: orderId, transaction_id: transactionId, amount: 15_000 }]);
    } finally {
      await mock.close();
    }
  } finally {
    await database.dispose();
  }
});
