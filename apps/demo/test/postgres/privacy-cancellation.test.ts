import { createPostgresPhoneCounter, migrate } from "@pagaqr/postgres";
import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { buyerSessionHash, newBuyerSession } from "../../src/store/buyer-session";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";
import { purgeBlockedBuyerLinks } from "../../src/store/privacy-blocks";
import { applyPrivacyCancellation, recordCancellationNotice } from "../../src/store/privacy-cancellation";
import { reviewCancellation } from "../../src/store/privacy-cancellation-review";
import { recordPrivacyRequest } from "../../src/store/privacy-cases";
import { openOrder } from "../support/order-repository-contract";

test("replays the recorded prescription after restoration and notifies only after suppression", async () => {
  const original = await isolatedDatabase();
  let restored: Awaited<ReturnType<typeof original.copyForRecovery>>;
  try {
    await migrateStore(original.pool);
    const order = openOrder();
    const verifiedOwner = buyerSessionHash(newBuyerSession());
    await createPostgresOrderRepository(original.pool).insert(order, verifiedOwner);
    restored = await original.copyForRecovery(() => true);
    if (!restored) throw new Error("No restored fixture");
    const repository = createPostgresOrderRepository(restored.pool);
    const caseId = randomUUID();
    const basisRef = randomUUID();
    const communicationRef = randomUUID();
    const at = new Date("2026-12-04T12:00:00Z");
    const until = new Date("2027-12-04T06:00:00Z");
    const prescription = {
      caseId,
      basisRef,
      orderId: order.id,
      verifiedOwner,
      periodFrom: "2026-12-04",
      period: 12,
      unit: "months" as const,
      at,
    };
    expect(await repository.ownerOf(order.id)).toBe(verifiedOwner);
    expect(await applyPrivacyCancellation(restored.pool, prescription)).toBe(false);
    expect(
      await recordPrivacyRequest(restored.pool, {
        caseId,
        orderId: order.id,
        verifiedOwner,
        right: "cancellation",
        receivedAt: at,
        respondBy: new Date("2026-12-18T12:00:00Z"),
      }),
    ).toBe(true);
    expect(
      await applyPrivacyCancellation(restored.pool, {
        ...prescription,
        verifiedOwner: buyerSessionHash(newBuyerSession()),
      }),
    ).toBe(false);
    expect(await applyPrivacyCancellation(restored.pool, prescription)).toBe(true);
    expect(await applyPrivacyCancellation(restored.pool, prescription)).toBe(false);
    expect(await repository.ownerOf(order.id)).toBeUndefined();
    expect(
      (
        await restored.pool.query(
          "SELECT basis_ref, period_value, period_unit, blocked_until FROM store_privacy_cancellation_terms",
        )
      ).rows,
    ).toEqual([{ basis_ref: basisRef, period_value: 12, period_unit: "months", blocked_until: until }]);
    expect(await purgeBlockedBuyerLinks(restored.pool, new Date(until.getTime() - 1))).toBe(0);
    expect(await recordCancellationNotice(restored.pool, { caseId, communicationRef, at: until })).toBe(
      false,
    );
    expect(await purgeBlockedBuyerLinks(restored.pool, until)).toBe(1);
    expect(await recordCancellationNotice(restored.pool, { caseId, communicationRef, at: until })).toBe(true);
    expect(await recordCancellationNotice(restored.pool, { caseId, communicationRef, at: until })).toBe(
      false,
    );
    expect(await repository.ownerOf(order.id)).toBeUndefined();
    expect(
      (
        await restored.pool.query(
          "SELECT decision, communicated_at, communication_ref FROM store_privacy_requests",
        )
      ).rows,
    ).toEqual([{ decision: "performed", communicated_at: until, communication_ref: communicationRef }]);
  } finally {
    await restored?.dispose();
    await original.dispose();
  }
});

test("records the scope of a cancellation across the deployed demo schema without copying values", async () => {
  const db = await isolatedDatabase();
  try {
    await migrate(db.pool);
    await migrateStore(db.pool);
    const order = openOrder();
    const verifiedOwner = buyerSessionHash(newBuyerSession());
    const caseId = randomUUID();
    const phoneKeySecret = randomUUID();
    const at = new Date("2026-12-04T12:00:00Z");
    await createPostgresOrderRepository(db.pool).insert(order, verifiedOwner);
    await createPostgresPhoneCounter(db.pool, phoneKeySecret).observe({
      sessionId: verifiedOwner,
      phone: "5510203040",
      observedAtMs: at.getTime(),
    });
    await db.pool.query(
      `INSERT INTO pagaqr_attempts (attempt_id, order_id, order_version, amount, channel, state, charge_id, expires_at)
       VALUES ('fixture-review', $1, $2, $3, 'qr', 'charge_issued', 'fixture-charge', $4)`,
      [order.id, order.version, order.totalCentavos, at],
    );
    await db.pool.query(
      `INSERT INTO pagaqr_notice_receipts (event_id, received_at, body_sha256, charge_id)
       VALUES ('fixture-event', $1, $2, 'fixture-charge')`,
      [at, "a".repeat(64)],
    );
    await db.pool.query("INSERT INTO pagaqr_events (event_id, received_at) VALUES ('fixture-event', $1)", [
      at,
    ]);
    await recordPrivacyRequest(db.pool, {
      caseId,
      orderId: order.id,
      verifiedOwner,
      right: "cancellation",
      receivedAt: at,
      respondBy: new Date("2026-12-18T12:00:00Z"),
    });
    const input = { caseId, verifiedOwner, phoneKeySecret, at };
    await expect(
      reviewCancellation(db.pool, { ...input, verifiedOwner: buyerSessionHash(newBuyerSession()) }),
    ).resolves.toBeUndefined();
    const review = await reviewCancellation(db.pool, input);
    expect(review).toEqual(
      expect.arrayContaining([
        { dataset: "store_orders", status: "linked" },
        { dataset: "pagaqr_attempts", status: "linked" },
        { dataset: "pagaqr_notice_receipts", status: "linked" },
        { dataset: "pagaqr_events", status: "linked" },
        { dataset: "pagaqr_session_phones", status: "linked" },
        { dataset: "pagaqr_confirmations", status: "absent" },
        { dataset: "store_evidence_read_audit", status: "no_order_key" },
      ]),
    );
    const { rows } = await db.pool.query("SELECT datasets FROM store_privacy_cancellation_reviews");
    expect(rows).toEqual([{ datasets: review }]);
    for (const protectedValue of [verifiedOwner, phoneKeySecret, "5510203040", order.id]) {
      expect(JSON.stringify(rows)).not.toContain(protectedValue);
    }
    await db.pool.query("CREATE TABLE store_fixture_unmapped (order_id text)");
    await expect(reviewCancellation(db.pool, input)).rejects.toThrow("Update the cancellation inventory");
  } finally {
    await db.dispose();
  }
});
