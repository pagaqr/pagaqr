import { randomUUID } from "node:crypto";
import { createSafeLogger } from "pagaqr";
import { expect, test } from "vitest";
import type { Pool } from "pg";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { migrateStore } from "../../src/store/store-schema";
import { createDemoTelemetry } from "../../src/pagaqr/telemetry";
import * as review from "../../src/store/security-review";

test("opens an assigned incident for a critical signal and records a review without opening one", async () => {
  const at = new Date("2026-12-04T12:00:00Z");
  const signals: string[] = [];
  const logger = createSafeLogger(
    createDemoTelemetry({ log: () => undefined, alert: (line) => signals.push(line) }),
    { now: () => at },
  );
  logger.event("notice_pending", {});
  logger.event("notice_receipt_conflict", { eventId: "synthetic-notice-id" });
  const db = await isolatedDatabase();
  try {
    await migrateStore(db.pool);
    const record = Reflect.get(review, "recordSecurityReview") as (
      pool: Pool,
      decision: { caseId: string; signal: unknown; at: Date },
    ) => Promise<unknown>;
    expect(record).toBeTypeOf("function");
    expect(signals).toHaveLength(2);
    const reviewed = { caseId: randomUUID(), signal: JSON.parse(signals[0] ?? ""), at };
    const critical = { caseId: randomUUID(), signal: JSON.parse(signals[1] ?? ""), at };
    await record(db.pool, reviewed);
    await record(db.pool, critical);
    await record(db.pool, critical);
    await expect(
      record(db.pool, {
        caseId: randomUUID(),
        signal: { event: "security_alert", priority: "critical", signal: "unknown" },
        at,
      }),
    ).rejects.toThrow("Invalid security signal");
    expect(
      (
        await db.pool.query(
          "SELECT case_id, status, reason, assigned_queue, reviewed_at FROM store_security_reviews ORDER BY status",
        )
      ).rows,
    ).toEqual([
      {
        case_id: critical.caseId,
        status: "open",
        reason: "receipt_integrity",
        assigned_queue: "payment_operations",
        reviewed_at: at,
      },
      {
        case_id: reviewed.caseId,
        status: "review",
        reason: "awaiting_payment_evidence",
        assigned_queue: null,
        reviewed_at: at,
      },
    ]);
  } finally {
    await db.dispose();
  }
});

test("classifies a synthetic evidence copy and records containment after a privilege check", async () => {
  const db = await isolatedDatabase();
  const at = new Date("2026-12-04T12:00:00Z");
  const caseId = randomUUID();
  const role = "exercise_reader_" + randomUUID().replaceAll("-", "");
  const client = await db.pool.connect();
  const marker = randomUUID();
  let roleCreated = false;
  try {
    await migrateStore(db.pool);
    await expect(
      review.recordSecurityReview(db.pool, {
        caseId,
        at,
        signal: {
          event: "security_alert",
          signal: "evidence_copy_exercise",
          scope: "receipt_fingerprint",
          raw: marker,
        },
      }),
    ).resolves.toBe(true);
    await client.query(`CREATE ROLE ${role}`);
    roleCreated = true;
    await client.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    await client.query(`SET ROLE ${role}`);
    await expect(client.query("SELECT * FROM store_evidence_read_audit")).rejects.toMatchObject({
      code: "42501",
    });
    await client.query("RESET ROLE");
    const followup = Reflect.get(review, "recordCopyExerciseFollowup") as (
      pool: Pool,
      input: { caseId: string; verifiedAt: Date },
    ) => Promise<boolean>;
    const verifiedAt = new Date(at.getTime() + 10_000);
    expect(await followup(db.pool, { caseId, verifiedAt })).toBe(true);
    expect(await followup(db.pool, { caseId, verifiedAt })).toBe(false);
    const { rows } = await db.pool.query(
      "SELECT * FROM store_security_reviews s JOIN store_security_followups f USING (case_id)",
    );
    expect(rows).toMatchObject([
      {
        case_id: caseId,
        status: "open",
        reason: "unauthorized_evidence_copy",
        impact_scope: "receipt_fingerprint",
        buyer_advice: "verify_receipt_with_store",
        corrective_action: "restrict_evidence_read",
        verification: "unauthorized_read_denied",
        verified_at: verifiedAt,
      },
    ]);
    expect(JSON.stringify(rows)).not.toContain(marker);
  } finally {
    try {
      await client.query("RESET ROLE");
      if (roleCreated) {
        await client.query(`DROP OWNED BY ${role}`);
        await client.query(`DROP ROLE ${role}`);
      }
    } finally {
      client.release();
      await db.dispose();
    }
  }
});
