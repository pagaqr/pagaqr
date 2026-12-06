import { migrate } from "@pagaqr/postgres";
import { expect, test, vi } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { buyerSessionCookie, buyerSessionHash, newBuyerSession } from "../../src/store/buyer-session";
import { createPaymentSummaryRoute, PAYMENT_SUMMARY_NOTICE_VERSION } from "../../src/store/payment-summary";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";
import { openOrder } from "../support/order-repository-contract";

test("requires a new notice and a separate affirmative action before returning an optional payment summary", async () => {
  const db = await isolatedDatabase();
  const origin = "https://privacy-fixture.example";
  vi.stubEnv("PAGAQR_STORE_ORIGIN", origin);
  try {
    await migrate(db.pool);
    await migrateStore(db.pool);
    const repository = createPostgresOrderRepository(db.pool);
    const order = openOrder();
    const session = newBuyerSession();
    const at = new Date("2026-12-04T00:00:00Z");
    await repository.insert(order, buyerSessionHash(session));
    await db.pool.query(
      `INSERT INTO pagaqr_attempts (attempt_id, order_id, order_version, amount, channel, state, expires_at)
       VALUES ('fixture-summary', $1, $2, $3, 'qr', 'paid', $4)`,
      [order.id, order.version, order.totalCentavos, at],
    );
    await db.pool.query(
      `INSERT INTO pagaqr_confirmations (order_id, attempt_id, transaction_id, amount, confirmed_at)
       VALUES ($1, 'fixture-summary', 'fixture-transaction', $2, $3)`,
      [order.id, order.totalCentavos, at],
    );
    await repository.recordPrivacyNotice(order.id, "phone-a", at);
    await db.pool.query(
      `INSERT INTO store_privacy_consents (order_id, order_version, notice_version, purpose, consented_at)
       VALUES ($1, $2, 'phone-a', 'send_order_charge', $3)`,
      [order.id, order.version, at],
    );
    const handle = createPaymentSummaryRoute(repository);
    const request = (noticeVersion: string, consent: boolean, buyer = session) =>
      handle(
        new Request(origin + "/api/store/summary", {
          method: "POST",
          headers: { origin, cookie: buyerSessionCookie(buyer, true), "content-type": "application/json" },
          body: JSON.stringify({ consent, noticeVersion }),
        }),
        { params: Promise.resolve({ orderId: order.id }) },
      );
    expect((await request("phone-a", true)).status).toBe(400);
    expect((await request(PAYMENT_SUMMARY_NOTICE_VERSION, true)).status).toBe(404);
    await repository.recordPrivacyNotice(order.id, PAYMENT_SUMMARY_NOTICE_VERSION, at);
    expect((await request(PAYMENT_SUMMARY_NOTICE_VERSION, false)).status).toBe(400);
    expect((await request(PAYMENT_SUMMARY_NOTICE_VERSION, true, newBuyerSession())).status).toBe(404);
    const result = await request(PAYMENT_SUMMARY_NOTICE_VERSION, true);
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(await result.json()).toEqual({ paidAt: at.toISOString(), totalCentavos: order.totalCentavos });
    expect((await request(PAYMENT_SUMMARY_NOTICE_VERSION, true)).status).toBe(200);
    expect(
      (await db.pool.query("SELECT purpose, notice_version FROM store_privacy_consents ORDER BY purpose"))
        .rows,
    ).toEqual([
      { purpose: "optional_payment_summary", notice_version: PAYMENT_SUMMARY_NOTICE_VERSION },
      { purpose: "send_order_charge", notice_version: "phone-a" },
    ]);
  } finally {
    vi.unstubAllEnvs();
    await db.dispose();
  }
});
