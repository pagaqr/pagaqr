import { randomUUID } from "node:crypto";
import { migrate } from "@pagaqr/postgres";
import { expect, test } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";
import { createRefundReview, exportOrderLedger, recordLedgerSource } from "../../src/store/refund-review";
import { centavos } from "pagaqr";
import { openOrder } from "../support/order-repository-contract";

test("prevents a refund requester from authorizing the same review", async () => {
  const db = await isolatedDatabase();
  const client = await db.pool.connect();
  const reviewer = "reviewer_" + randomUUID().replaceAll("-", "");
  const caseId = randomUUID();
  const at = new Date("2026-12-04T20:00:00.000Z");
  const order = openOrder();
  try {
    await migrate(db.pool);
    await migrateStore(db.pool);
    await createPostgresOrderRepository(db.pool).insert(order);
    const {
      rows: [actor],
    } = await client.query<{ actor: string }>("SELECT session_user AS actor");
    expect(actor?.actor).toBeTruthy();
    const cases = createRefundReview(client);
    const cents = centavos(1);
    if (!cents.ok) throw new Error("Invalid fixture amount");
    expect(await cases.request({ orderId: openOrder().id, caseId, at, amount: cents.value })).toBe(false);
    expect(await cases.request({ orderId: order.id, caseId, at, amount: cents.value })).toBe(false);
    await client.query(
      "INSERT INTO pagaqr_attempts (attempt_id, order_id, order_version, amount, channel, state, expires_at) VALUES ('paid-attempt', $1, 1, $2, 'qr', 'paid', $3)",
      [order.id, order.totalCentavos, at],
    );
    await client.query(
      "INSERT INTO pagaqr_confirmations (order_id, attempt_id, transaction_id, amount, confirmed_at) VALUES ($1, 'paid-attempt', 'paid-transaction', $2, $3)",
      [order.id, order.totalCentavos, at],
    );
    expect(await cases.request({ orderId: order.id, caseId, at, amount: cents.value })).toBe(true);
    expect(await cases.request({ orderId: order.id, caseId, at, amount: cents.value })).toBe(false);
    expect(await cases.resolve(caseId, at, "returned", randomUUID())).toBe(false);
    expect(await cases.approve(caseId, at)).toBe(false);
    await client.query("CREATE ROLE " + reviewer);
    await client.query("GRANT USAGE ON SCHEMA public TO " + reviewer);
    await client.query("GRANT SELECT ON store_refund_reviews TO " + reviewer);
    await client.query(
      "GRANT EXECUTE ON FUNCTION store_approve_refund(uuid, timestamptz), store_record_refund_result(uuid, timestamptz, text, uuid) TO " +
        reviewer,
    );
    await client.query("SET SESSION AUTHORIZATION " + reviewer);
    try {
      expect(await cases.approve(caseId, new Date(at.getTime() - 1))).toBe(false);
      expect(await cases.approve(caseId, at)).toBe(true);
      expect(await cases.approve(caseId, at)).toBe(false);
      await expect(
        client.query("UPDATE store_refund_reviews SET order_id = $1", [openOrder().id]),
      ).rejects.toThrow("permission denied");
      const reference = randomUUID();
      expect(await cases.resolve(caseId, at, "returned", reference)).toBe(true);
      expect(await cases.resolve(caseId, at, "declined", randomUUID())).toBe(false);
      expect((await client.query("SELECT * FROM store_refund_reviews")).rows).toEqual([
        {
          case_id: caseId,
          order_id: order.id,
          amount: "1",
          requested_by: actor?.actor,
          requested_at: at,
          approved_by: reviewer,
          approved_at: at,
          resolved_by: reviewer,
          resolved_at: at,
          outcome: "returned",
          receipt_ref: reference,
        },
      ]);
    } finally {
      await client.query("RESET SESSION AUTHORIZATION");
      await client.query("DROP OWNED BY " + reviewer);
      await client.query("DROP ROLE " + reviewer);
    }
  } finally {
    client.release();
    await db.dispose();
  }
});

test("links a sale and its reversal to the same payment and their separate proof", async () => {
  const db = await isolatedDatabase();
  const order = openOrder();
  const at = new Date("2026-12-04T20:00:00.000Z");
  const evidence = { orderId: order.id, accountRef: randomUUID(), saleReceiptRef: randomUUID() };
  try {
    await migrate(db.pool);
    await migrateStore(db.pool);
    await createPostgresOrderRepository(db.pool).insert(order);
    expect(await exportOrderLedger(db.pool, order.id, () => true)).toBeUndefined();
    await db.pool.query(
      "INSERT INTO pagaqr_attempts (attempt_id, order_id, order_version, amount, channel, state, expires_at) VALUES ('ledger-attempt', $1, 1, $2, 'qr', 'paid', $3)",
      [order.id, order.totalCentavos, at],
    );
    await db.pool.query(
      "INSERT INTO pagaqr_confirmations (order_id, attempt_id, transaction_id, amount, confirmed_at) VALUES ($1, 'ledger-attempt', 'ledger-payment', $2, $3)",
      [order.id, order.totalCentavos, at],
    );
    expect(await exportOrderLedger(db.pool, order.id, () => true)).toBeUndefined();
    expect(await recordLedgerSource(db.pool, evidence)).toBe(true);
    const sale = {
      kind: "sale",
      orderId: order.id,
      account: evidence.accountRef,
      payment: "ledger-payment",
      amount: order.totalCentavos,
      at,
      source: evidence.saleReceiptRef,
    };
    expect(await exportOrderLedger(db.pool, order.id, () => false)).toBeUndefined();
    expect(await exportOrderLedger(db.pool, order.id, (id) => id === order.id)).toEqual([sale]);
    const resolved = new Date(at.getTime() + 60_000);
    const proof = randomUUID();
    await db.pool.query(
      "INSERT INTO store_refund_reviews (case_id, order_id, requested_by, requested_at, approved_by, approved_at, resolved_by, resolved_at, outcome, receipt_ref, amount) VALUES ($1, $2, 'seller', $3, 'reviewer', $3, 'reviewer', $4, 'returned', $5, 1)",
      [randomUUID(), order.id, at, resolved, proof],
    );
    expect(await exportOrderLedger(db.pool, order.id, () => true)).toEqual([
      sale,
      { ...sale, kind: "reversal", amount: 1, at: resolved, source: proof },
    ]);
  } finally {
    await db.dispose();
  }
});

test("retains the original account and receipt on later ledger exports", async () => {
  const db = await isolatedDatabase();
  const order = openOrder();
  const at = new Date("2026-12-04T20:00:00Z");
  const accountRef = randomUUID();
  const receiptRef = randomUUID();
  try {
    await migrate(db.pool);
    await migrateStore(db.pool);
    await createPostgresOrderRepository(db.pool).insert(order);
    await db.pool.query(
      "INSERT INTO pagaqr_attempts (attempt_id, order_id, order_version, amount, channel, state, expires_at) VALUES ('ledger-stable', $1, 1, $2, 'qr', 'paid', $3)",
      [order.id, order.totalCentavos, at],
    );
    await db.pool.query(
      "INSERT INTO pagaqr_confirmations (order_id, attempt_id, transaction_id, amount, confirmed_at) VALUES ($1, 'ledger-stable', 'payment-stable', $2, $3)",
      [order.id, order.totalCentavos, at],
    );
    expect(
      await recordLedgerSource(db.pool, { orderId: order.id, accountRef, saleReceiptRef: receiptRef }),
    ).toBe(true);
    expect(
      await recordLedgerSource(db.pool, {
        orderId: order.id,
        accountRef: randomUUID(),
        saleReceiptRef: randomUUID(),
      }),
    ).toBe(false);

    expect((await db.pool.query("SELECT * FROM store_payment_ledger_refs")).rows).toMatchObject([
      { order_id: order.id, account_ref: accountRef, sale_receipt_ref: receiptRef },
    ]);
  } finally {
    await db.dispose();
  }
});
