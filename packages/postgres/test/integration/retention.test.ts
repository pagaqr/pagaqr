import { centavosSinValidar } from "pagaqr";
import type { OrderId } from "pagaqr";
import { expect, test } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import * as postgres from "../../src/index.js";

test("purges only expired phone hashes without reopening a confirmed payment", async () => {
  const db = await isolatedDatabase();
  const now = new Date("2026-12-03T12:00:00Z");
  const windowMs = 600_000;
  const amount = centavosSinValidar(1);
  const old = "paid" as OrderId;
  const fresh = "fresh" as OrderId;
  const key = "synthetic-phone-hmac";
  const cutoff = new Date(now.getTime() - windowMs);
  try {
    await postgres.migrate(db.pool);
    const persistence = postgres.createPostgresPersistence(db.pool);
    const reserve = (orderId: OrderId, at: Date) =>
      persistence.reserveCharge({
        snapshot: { orderId, cancelled: false, version: 1, total: amount },
        channel: "push",
        phoneKey: key,
        now: at,
        expiresAt: new Date(at.getTime() + windowMs),
      });
    const paid = await reserve(old, cutoff);
    if (!paid.reserved) throw new Error("The fixture did not reserve");
    expect((await reserve(fresh, new Date(cutoff.getTime() + 1))).reserved).toBe(true);
    await persistence.recordChargeIssued({ attemptId: paid.attempt.attemptId, chargeId: "synthetic-charge" });
    await persistence.applyReconciliation({
      attemptId: paid.attempt.attemptId,
      decidedAt: cutoff,
      decision: { kind: "confirm", amount, transactionId: "synthetic-transaction", alerts: [] },
    });
    await db.pool.query("INSERT INTO pagaqr_session_phones VALUES ($1, $4, $5), ($2, $4, $6), ($3, $4, $7)", [
      "old-session",
      "fresh-session",
      "retained-session",
      key,
      new Date(now.getTime() - 3_600_000),
      now,
      new Date(now.getTime() - 30 * 60_000),
    ]);
    await db.pool.query(
      "INSERT INTO pagaqr_qr_material (order_id, charge_id, payload, expires_at) VALUES ($1, $2, $3, $4), ($5, $6, $7, $8)",
      [
        old,
        "old-charge",
        "expired fixture",
        now,
        fresh,
        "fresh-charge",
        "fresh fixture",
        new Date(now.getTime() + 1),
      ],
    );
    const purge = Reflect.get(postgres, "purgeExpiredPhoneData") as
      ((pool: typeof db.pool, options: { now: Date; windowMs: number }) => Promise<unknown>) | undefined;
    expect(purge).toBeTypeOf("function");
    expect(await purge?.(db.pool, { now, windowMs })).toEqual({ attempts: 1, sessions: 1, qrMaterials: 1 });
    const attempts = await db.pool.query("SELECT order_id, phone_key FROM pagaqr_attempts ORDER BY order_id");
    expect(attempts.rows).toEqual([
      { order_id: fresh, phone_key: key },
      { order_id: old, phone_key: null },
    ]);
    const sessions = await db.pool.query(
      "SELECT session_key FROM pagaqr_session_phones ORDER BY session_key",
    );
    expect(sessions.rows).toEqual([{ session_key: "fresh-session" }, { session_key: "retained-session" }]);
    expect((await db.pool.query("SELECT order_id FROM pagaqr_qr_material")).rows).toEqual([
      { order_id: fresh },
    ]);
    expect(await persistence.confirmedTransactionId(old)).toBe("synthetic-transaction");
    expect(await reserve(old, now)).toEqual({ reserved: false, reason: "order_already_paid" });
  } finally {
    await db.dispose();
  }
});
