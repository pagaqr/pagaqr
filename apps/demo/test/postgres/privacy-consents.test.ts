import { expect, test } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";
import { openOrder } from "../support/order-repository-contract";

test("keeps the phone manifestation scoped to its approved purpose and notice", async () => {
  const db = await isolatedDatabase();
  try {
    await migrateStore(db.pool);
    const order = openOrder();
    await createPostgresOrderRepository(db.pool).insert(order);
    const publishedAt = new Date("2026-12-04T00:00:00.000Z");
    await db.pool.query(
      "INSERT INTO store_privacy_notices (order_id, notice_version, available_at) VALUES ($1, 'notice-a', $2)",
      [order.id, publishedAt],
    );
    await db.pool.query(
      "INSERT INTO store_privacy_consents (order_id, order_version, notice_version, purpose, consented_at) VALUES ($1, $2, 'notice-a', 'send_order_charge', $3)",
      [order.id, order.version, publishedAt],
    );
    await expect(
      db.pool.query(
        "INSERT INTO store_privacy_consents SELECT order_id, order_version, notice_version, 'synthetic_new_purpose', consented_at FROM store_privacy_consents WHERE order_id = $1",
        [order.id],
      ),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      db.pool.query(
        "INSERT INTO store_privacy_consents SELECT order_id, order_version, 'notice-b', purpose, consented_at FROM store_privacy_consents WHERE order_id = $1",
        [order.id],
      ),
    ).rejects.toMatchObject({ code: "23503" });
    expect((await db.pool.query("SELECT purpose, notice_version FROM store_privacy_consents")).rows).toEqual([
      { purpose: "send_order_charge", notice_version: "notice-a" },
    ]);
  } finally {
    await db.dispose();
  }
});
