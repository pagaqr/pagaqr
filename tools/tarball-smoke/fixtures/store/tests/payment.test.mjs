import { startPeyMock } from "@pagaqr/check/pey-mock";
import { expect, test } from "vitest";
import { installedDatabase } from "./database.mjs";
import { issueOrder } from "./shop.mjs";

test("confirms the synthetic order once after two authenticated deliveries", async () => {
  const database = await installedDatabase();
  try {
    const { persistence, pool } = await database.application();
    const mock = await startPeyMock();
    try {
      const { handler, chargeId, orderId } = await issueOrder(persistence, mock);
      const { transactionId } = mock.pay(chargeId);
      const notice = await mock.prepareWebhook(transactionId);
      const request = { rawBody: new TextEncoder().encode(notice.body), headers: notice.headers };
      expect((await handler(request)).status).toBe(200);
      expect((await handler(request)).status).toBe(200);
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
