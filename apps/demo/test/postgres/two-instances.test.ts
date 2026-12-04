import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import { afterEach, beforeEach, expect, test } from "vitest";
import { MOCK_APPROVED_CLABE } from "../../../../packages/postgres/test/integration/support/startup.js";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import type { PaymentConfig } from "../../src/pagaqr/config";
import { ORDER_TERMS_VERSION } from "../../src/order-terms";
import { startPayments, type Payments } from "../../src/pagaqr/compose";
import { catalog } from "../../src/store/catalog";
import { createOrderService } from "../../src/store/order-service";
import { createOrderSnapshotPort } from "../../src/store/order-snapshot";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";

const ORIGIN = "http://localhost:3000";
let db: IsolatedDatabase;
let pey: PeyMock;
const started: Payments[] = [];

beforeEach(async () => {
  db = await isolatedDatabase();
  pey = await startPeyMock();
});

afterEach(async () => {
  await Promise.all(started.splice(0).map((payments) => payments.pool.end()));
  await pey.close();
  await db.dispose();
});

function config(): PaymentConfig {
  return {
    databaseUrl: db.url,
    environment: "test",
    peyBaseUrl: pey.baseUrl,
    peyApiKey: pey.apiKey,
    peyApiKeyId: pey.apiKeyId,
    bankAccountId: pey.bankAccountId,
    approvedClabe: MOCK_APPROVED_CLABE,
    webhookSecrets: [pey.webhookSecret],
    phoneKeySecret: "synthetic-phone-key-secret-0123456789",
    storeOrigin: ORIGIN,
    merchantName: "Café Origen S.A. de C.V.",
    cronSecret: "synthetic-cron-secret-0123456789abcdef",
  };
}

/** One instance of the store: its own pools and SDK composition over the shared database. */
async function instance() {
  const repository = createPostgresOrderRepository(db.pool);
  const payments = await startPayments(config(), {
    orders: createOrderSnapshotPort(repository),
    authorizeOrderAccess: () => ({ sessionId: "synthetic-session" }),
    migrateStore,
  });
  started.push(payments);
  return { orders: createOrderService(repository, catalog), payments };
}

// Acceptance: a store of several instances behaves as one.
test("serves an order and its QR from another instance", async () => {
  const [a, b] = [await instance(), await instance()];
  const created = await a.orders.create([{ productId: "taza-barro", quantity: 2 }], undefined, {
    termsVersion: ORDER_TERMS_VERSION,
    totalCentavos: 17000,
  });
  if (!created.ok) throw new Error("expected an order");
  const order = created.value;
  const charge = await a.payments.charge(
    new Request(ORIGIN + "/api/pagaqr/charge", {
      method: "POST",
      headers: { "content-type": "application/json", Origin: ORIGIN },
      body: JSON.stringify({ orderId: order.id, orderVersion: order.version, channel: "qr" }),
    }),
  );
  expect(charge.status).toBe(201);
  const status = await b.payments.status(new Request(ORIGIN + "/status"), order.id);
  expect(await status.json()).toEqual({ state: "charge_issued", channel: "qr" });
  const image = await b.payments.qr(new Request(ORIGIN + "/qr"), order.id);
  expect(image.status).toBe(200);
  expect(image.headers.get("Content-Type")).toBe("image/png");
});

test("counts the phones of a session in the shared database", async () => {
  const a = await instance();
  const created = await a.orders.create([{ productId: "taza-barro", quantity: 1 }], undefined, {
    termsVersion: ORDER_TERMS_VERSION,
    totalCentavos: 8500,
  });
  if (!created.ok) throw new Error("expected an order");
  const push = await a.payments.charge(
    new Request(ORIGIN + "/api/pagaqr/charge", {
      method: "POST",
      headers: { "content-type": "application/json", Origin: ORIGIN },
      body: JSON.stringify({
        orderId: created.value.id,
        orderVersion: created.value.version,
        channel: "push",
        phone: "5511223344",
      }),
    }),
  );
  expect(push.status).toBe(202);
  const { rows } = await db.pool.query<{ n: number }>("SELECT count(*)::int AS n FROM pagaqr_session_phones");
  expect(rows[0]?.n).toBe(1);
});
