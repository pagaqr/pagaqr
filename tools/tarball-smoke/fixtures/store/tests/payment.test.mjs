import { startPeyMock } from "@pagaqr/check/pey-mock";
import { PagaqrStartupError } from "pagaqr/app";
import { expect, test } from "vitest";
import { installedDatabase } from "./database.mjs";
import * as shop from "./shop.mjs";

async function withOrder(run, checkStartup = false) {
  const database = await installedDatabase();
  try {
    const { persistence, pool } = await database.application();
    const mock = await startPeyMock();
    const lookups = [];
    const query = (...args) => {
      lookups.push(args);
      return pool.query(...args);
    };
    try {
      if (checkStartup) {
        await expect(shop.mountShop(persistence, mock, query, "111111111111111111")).rejects.toMatchObject({
          constructor: PagaqrStartupError,
          codes: ["bank_account_clabe_mismatch"],
        });
      }
      const { checkout, notice, orderId } = await shop.mountShop(persistence, mock, query);
      const response = await checkout(
        new Request(shop.STORE_ORIGIN + "/checkout", {
          method: "POST",
          headers: { origin: shop.STORE_ORIGIN, "content-type": "application/json" },
          body: JSON.stringify({ orderId, orderVersion: 1, channel: "qr" }),
        }),
      );
      expect(response.status).toBe(201);
      expect(await response.json()).toMatchObject({ kind: "qr" });
      const { rows: attempts } = await pool.query(
        "SELECT attempt_id, charge_id FROM pagaqr_attempts WHERE order_id = $1",
        [orderId],
      );
      expect(attempts).toHaveLength(1);
      const [{ attempt_id: attemptId, charge_id: chargeId }] = attempts;
      expect(attemptId).toBeTruthy();
      expect(chargeId).toBeTruthy();
      await run({ mock, pool, orderId, attemptId, chargeId, notice, lookups });
    } finally {
      await mock.close();
    }
  } finally {
    await database.dispose();
  }
}

async function payment(mock, chargeId) {
  const { transactionId } = mock.pay(chargeId);
  const envelope = await mock.prepareWebhook(transactionId);
  const request = () =>
    new Request(shop.STORE_ORIGIN + "/webhook", {
      method: "POST",
      headers: envelope.headers,
      body: envelope.body,
    });
  return { transactionId, envelope, request };
}

test("confirms the synthetic order once after two authenticated deliveries", async () => {
  await withOrder(async ({ mock, pool, orderId, attemptId, chargeId, notice }) => {
    const { transactionId, envelope, request } = await payment(mock, chargeId);
    expect(JSON.parse(envelope.body).concept).toBe(attemptId);

    const unsigned = new Headers(envelope.headers);
    unsigned.delete("webhook-signature");
    expect(
      (
        await notice(
          new Request(shop.STORE_ORIGIN + "/webhook", {
            method: "POST",
            headers: unsigned,
            body: envelope.body,
          }),
        )
      ).status,
    ).toBe(401);

    mock.script("GET", "/transaction/" + transactionId, [{ kind: "respond", status: 404, body: {} }]);
    expect((await notice(request())).status).toBe(200);
    expect(
      (await pool.query("SELECT order_id FROM pagaqr_confirmations WHERE order_id = $1", [orderId])).rows,
    ).toEqual([]);

    expect((await notice(request())).status).toBe(200);
    expect((await notice(request())).status).toBe(200);
    expect(
      (
        await pool.query(
          "SELECT order_id, transaction_id, amount::int FROM pagaqr_confirmations WHERE order_id = $1",
          [orderId],
        )
      ).rows,
    ).toEqual([{ order_id: orderId, transaction_id: transactionId, amount: 15_001 }]);
    expect(
      mock
        .requests()
        .some(({ method, path }) => method === "GET" && path === "/transaction/" + transactionId),
    ).toBe(true);
  }, true);
});

test("settles the exact cent amount observed by the buyer", async () => {
  await withOrder(async ({ mock, pool, orderId, chargeId, notice }) => {
    const { request } = await payment(mock, chargeId);
    expect((await notice(request())).status).toBe(200);
    expect(
      (await pool.query("SELECT amount::int FROM pagaqr_confirmations WHERE order_id = $1", [orderId])).rows,
    ).toEqual([{ amount: 15_001 }]);
  });
});

test("rejects a second distinct transaction for the same order at the database boundary", async () => {
  await withOrder(async ({ pool, orderId, attemptId }) => {
    const insert = (txn) =>
      pool.query(
        "INSERT INTO pagaqr_confirmations (order_id, attempt_id, transaction_id, amount, confirmed_at) VALUES ($1, $2, $3, $4, now())",
        [orderId, attemptId, txn, 15_001],
      );
    await insert("first-synthetic-transaction");
    const result = await insert("second-synthetic-transaction").then(
      () => "inserted",
      (error) => error.code,
    );
    expect(result).toBe("23505");
  });
});

test("passes the order identifier as a bound value to the real database", async () => {
  await withOrder(({ orderId, lookups }) => {
    expect(lookups.length).toBeGreaterThan(0);
    for (const lookup of lookups) expect(lookup).toEqual(["SELECT $1::text AS order_id", [orderId]]);
  });
});
