import { randomUUID } from "node:crypto";
import { migrate } from "@pagaqr/postgres";
import { centavos, type OrderId } from "pagaqr";
import type { Pool, PoolClient } from "pg";
import { expect, test } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { ORDER_TERMS_VERSION } from "../../src/order-terms";
import { createConsumerClaims } from "../../src/store/consumer-claims";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";
import { createRefundReview, recordLedgerSource } from "../../src/store/refund-review";
import { openOrder } from "../support/order-repository-contract";

const at = new Date("2026-12-09T18:00:00Z");
const later = new Date(at.getTime() + 1_000);

test("caps refunds at the amount charged and all compensation at 120 percent of it per order", async () => {
  const db = await isolatedDatabase();
  const owner = await db.pool.connect();
  const operator = "cap_operator_" + randomUUID().replaceAll("-", "");
  try {
    await prepare(db.pool, owner, operator);
    const claims = createConsumerClaims(owner);
    const refunds = createRefundReview(owner);

    const capped = await paidOrder(db.pool);
    const paid = capped.paid;
    const minimum = Math.ceil(paid / 5);
    const refundClaim = await openClaim(owner, capped.id, "refund");
    const replacementClaim = await openClaim(owner, capped.id, "replacement");
    const smallRefund = await requestRefund(owner, capped.id, 1);

    const bonusOnly = await paidOrder(db.pool);
    const generousBonus = await openClaim(owner, bonusOnly.id, "replacement");

    const refunded = await paidOrder(db.pool);
    const fullRefund = await requestRefund(owner, refunded.id, paid);
    const secondRefund = await openClaim(owner, refunded.id, "refund");
    const replacementAfterRefund = await openClaim(owner, refunded.id, "replacement");

    await owner.query("SET SESSION AUTHORIZATION " + operator);
    try {
      expect(await claims.decide(refundClaim, later, "refund", minimum + 1)).toBe(false);
      expect(await claims.decide(refundClaim, later, "refund", minimum)).toBe(true);
      expect(await claims.decide(replacementClaim, later, "replacement", minimum)).toBe(false);
      expect(await claims.decide(replacementClaim, later, "declined", 0)).toBe(true);
      expect(await refunds.approve(smallRefund, later)).toBe(false);

      expect(await claims.decide(generousBonus, later, "replacement", paid + minimum + 1)).toBe(false);
      expect(await claims.decide(generousBonus, later, "replacement", paid + minimum)).toBe(true);

      expect(await refunds.approve(fullRefund, later)).toBe(true);
      expect(await claims.decide(secondRefund, later, "refund", minimum)).toBe(false);
      expect(await claims.decide(replacementAfterRefund, later, "replacement", minimum)).toBe(true);
    } finally {
      await owner.query("RESET SESSION AUTHORIZATION");
    }
    await openClaim(owner, capped.id, "refund");
    await openClaim(owner, bonusOnly.id, "replacement");
  } finally {
    await dropOperator(owner, operator);
    owner.release();
    await db.dispose();
  }
});

test("locks the order so two approvals at the same time cannot pass the cap together", async () => {
  const db = await isolatedDatabase();
  const owner = await db.pool.connect();
  const first = await db.pool.connect();
  const second = await db.pool.connect();
  const operator = "cap_operator_" + randomUUID().replaceAll("-", "");
  try {
    await prepare(db.pool, owner, operator);
    const order = await paidOrder(db.pool);
    const minimum = Math.ceil(order.paid / 5);
    const one = await openClaim(owner, order.id, "refund");
    const other = await openClaim(owner, order.id, "refund");
    for (const session of [first, second]) await session.query("SET SESSION AUTHORIZATION " + operator);

    await first.query("BEGIN");
    expect(await createConsumerClaims(first).decide(one, later, "refund", minimum)).toBe(true);
    const {
      rows: [backend],
    } = await second.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
    const racing = createConsumerClaims(second).decide(other, later, "refund", minimum);
    expect(await waitsOnLock(owner, backend?.pid, racing)).toBe(true);
    await first.query("COMMIT");
    expect(await racing).toBe(false);

    await second.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    await expect(createConsumerClaims(second).decide(other, later, "refund", minimum)).rejects.toThrow(
      "read committed",
    );
    await second.query("ROLLBACK");
  } finally {
    for (const session of [first, second]) {
      await session.query("ROLLBACK").catch(() => undefined);
      await session.query("RESET SESSION AUTHORIZATION").catch(() => undefined);
      session.release();
    }
    await dropOperator(owner, operator);
    owner.release();
    await db.dispose();
  }
});

async function prepare(pool: Pool, owner: PoolClient, operator: string): Promise<void> {
  await migrate(pool);
  await migrateStore(pool);
  await owner.query("CREATE ROLE " + operator);
  await owner.query("GRANT USAGE ON SCHEMA public TO " + operator);
  await owner.query(
    "GRANT EXECUTE ON FUNCTION store_decide_consumer_claim(uuid,timestamptz,text,bigint), store_approve_refund(uuid,timestamptz) TO " +
      operator,
  );
}

async function dropOperator(owner: PoolClient, operator: string): Promise<void> {
  await owner.query("RESET SESSION AUTHORIZATION").catch(() => undefined);
  await owner.query("DROP OWNED BY " + operator).catch(() => undefined);
  await owner.query("DROP ROLE IF EXISTS " + operator);
}

async function paidOrder(pool: Pool): Promise<{ readonly id: OrderId; readonly paid: number }> {
  const draft = openOrder(2);
  const order = {
    ...draft,
    acceptance: {
      termsVersion: ORDER_TERMS_VERSION,
      orderVersion: draft.version,
      totalCentavos: draft.totalCentavos,
      acceptedAt: at.toISOString(),
    },
  };
  await createPostgresOrderRepository(pool).insert(order);
  const attemptId = randomUUID();
  await pool.query(
    "INSERT INTO pagaqr_attempts (attempt_id, order_id, order_version, amount, channel, state, expires_at) VALUES ($1, $2, $3, $4, 'qr', 'paid', $5)",
    [attemptId, order.id, order.version, order.totalCentavos, later],
  );
  await pool.query(
    "INSERT INTO pagaqr_confirmations (order_id, attempt_id, transaction_id, amount, confirmed_at) VALUES ($1, $2, $3, $4, $5)",
    [order.id, attemptId, randomUUID(), order.totalCentavos, at],
  );
  await recordLedgerSource(pool, {
    orderId: order.id,
    accountRef: randomUUID(),
    saleReceiptRef: randomUUID(),
  });
  return { id: order.id, paid: order.totalCentavos };
}

async function openClaim(owner: PoolClient, orderId: OrderId, requested: "refund" | "replacement") {
  const caseId = randomUUID();
  const opened = await createConsumerClaims(owner).open({
    caseId,
    orderId,
    kind: "product_mismatch",
    requested,
    evidenceRef: randomUUID(),
    basisRef: null,
    at,
  });
  expect(opened).toBe(true);
  return caseId;
}

async function requestRefund(owner: PoolClient, orderId: OrderId, amount: number) {
  const caseId = randomUUID();
  const cents = centavos(amount);
  if (!cents.ok) throw new Error("Invalid fixture amount");
  expect(await createRefundReview(owner).request({ caseId, orderId, at, amount: cents.value })).toBe(true);
  return caseId;
}

async function waitsOnLock(observer: PoolClient, pid: number | undefined, pending: Promise<unknown>) {
  let settled = false;
  pending.then(
    () => (settled = true),
    () => (settled = true),
  );
  for (let poll = 0; poll < 100 && !settled; poll++) {
    const { rows } = await observer.query<{ wait_event_type: string | null }>(
      "SELECT wait_event_type FROM pg_stat_activity WHERE pid = $1",
      [pid],
    );
    if (rows[0]?.wait_event_type === "Lock") return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return false;
}
