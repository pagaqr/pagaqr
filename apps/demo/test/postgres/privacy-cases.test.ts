import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import type { Pool } from "pg";
import type { OrderId } from "pagaqr";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";
import { buyerSessionHash, newBuyerSession } from "../../src/store/buyer-session";
import * as cases from "../../src/store/privacy-cases";
import { openOrder } from "../support/order-repository-contract";

interface RequestCase {
  caseId: string;
  orderId: OrderId;
  verifiedOwner: string;
  right: "rectification" | "access" | "opposition";
  receivedAt: Date;
  respondBy: Date;
}

interface Determination {
  caseId: string;
  decision: "performed";
  reason: "request_verified";
  decidedAt: Date;
  communicatedAt: Date;
  communicationRef: string;
}

test("keeps independently scoped privacy requests and records the decision and communication", async () => {
  const db = await isolatedDatabase();
  try {
    await migrateStore(db.pool);
    const repo = createPostgresOrderRepository(db.pool);
    const order = openOrder();
    const other = openOrder();
    const owner = buyerSessionHash(newBuyerSession());
    const foreign = buyerSessionHash(newBuyerSession());
    await repo.insert(order, owner);
    await repo.insert(other, foreign);
    const at = Date.UTC(2026, 11, 4);
    const receivedAt = new Date(at);
    const respondBy = new Date(at + 20 * 86_400_000);
    const receive = Reflect.get(cases, "recordPrivacyRequest") as (
      pool: Pool,
      input: RequestCase,
    ) => Promise<boolean>;
    const determine = Reflect.get(cases, "recordPrivacyDetermination") as (
      pool: Pool,
      input: Determination,
    ) => Promise<boolean>;
    expect(receive).toBeTypeOf("function");
    const common = { orderId: order.id, verifiedOwner: owner, receivedAt, respondBy };
    const access = { ...common, caseId: randomUUID(), right: "access" as const };
    const rectify = { ...common, caseId: randomUUID(), right: "rectification" as const };
    expect(await receive(db.pool, { ...access, orderId: other.id })).toBe(false);
    await expect(receive(db.pool, { ...access, verifiedOwner: "" })).rejects.toThrow(
      "Invalid privacy request",
    );
    expect(await receive(db.pool, access)).toBe(true);
    expect(await receive(db.pool, rectify)).toBe(true);
    const decidedAt = new Date(at + 60_000);
    const communicatedAt = new Date(at + 120_000);
    const resolution: Determination = {
      caseId: access.caseId,
      decision: "performed",
      reason: "request_verified",
      decidedAt,
      communicatedAt,
      communicationRef: randomUUID(),
    };
    await expect(determine(db.pool, { ...resolution, communicatedAt: new Date(at - 1) })).rejects.toThrow(
      "Invalid determination",
    );
    expect(await determine(db.pool, resolution)).toBe(true);
    expect(await determine(db.pool, { ...resolution, communicationRef: randomUUID() })).toBe(false);
    const { rows } = await db.pool.query("SELECT * FROM store_privacy_requests ORDER BY right_kind");
    expect(rows).toMatchObject([
      {
        case_id: access.caseId,
        order_id: order.id,
        right_kind: "access",
        received_at: receivedAt,
        respond_by: respondBy,
        decision: "performed",
        reason: "request_verified",
        decided_at: decidedAt,
        communicated_at: communicatedAt,
        communication_ref: resolution.communicationRef,
        operator_role: expect.any(String) as unknown,
      },
      {
        case_id: rectify.caseId,
        order_id: order.id,
        right_kind: "rectification",
        received_at: receivedAt,
        respond_by: respondBy,
        decision: null,
        communicated_at: null,
      },
    ]);
    expect(JSON.stringify(rows)).not.toContain(owner);
    expect(JSON.stringify(rows)).not.toContain(foreign);
    const { blockBuyerAccess } = await import("../../src/store/privacy-blocks");
    expect(
      await blockBuyerAccess(db.pool, {
        orderId: order.id,
        caseId: randomUUID(),
        verifiedOwner: owner,
        at: receivedAt,
        until: respondBy,
      }),
    ).toBe(true);
    expect(await repo.ownerOf(order.id)).toBeUndefined();
    expect(await receive(db.pool, { ...access, caseId: randomUUID(), verifiedOwner: foreign })).toBe(false);
    expect(await receive(db.pool, { ...access, caseId: randomUUID() })).toBe(true);
    const opposition = {
      ...common,
      caseId: randomUUID(),
      orderId: other.id,
      verifiedOwner: foreign,
      right: "opposition" as const,
    };
    const { createPhoneConsent } = await import("../../src/pagaqr/phone-consent");
    const { PRIVACY_NOTICE_VERSION } = await import("../../src/pagaqr/privacy-notice");
    const checkPhone = createPhoneConsent(db.pool);
    const use = {
      headers: new Headers({ "x-pagaqr-privacy-notice": PRIVACY_NOTICE_VERSION }),
      orderId: other.id,
      orderVersion: 1,
      sessionId: foreign,
      now: decidedAt,
    };
    expect(await checkPhone(use)).toBe(false);
    expect(await receive(db.pool, opposition)).toBe(true);
    await repo.recordPrivacyNotice(other.id, PRIVACY_NOTICE_VERSION, receivedAt);
    expect(await checkPhone(use)).toBe(true);
    const { stopPhoneUse } = await import("../../src/store/privacy-blocks");
    expect(await stopPhoneUse(db.pool, { ...opposition, reason: "opposition", at: decidedAt })).toBe(true);
    expect(
      await determine(db.pool, { ...resolution, caseId: opposition.caseId, communicationRef: randomUUID() }),
    ).toBe(true);
    expect(await checkPhone(use)).toBe(false);
    expect(await repo.ownerOf(other.id)).toBe(foreign);
  } finally {
    await db.dispose();
  }
});
