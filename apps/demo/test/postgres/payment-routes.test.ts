import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import { afterEach, beforeEach, expect, test } from "vitest";
import { MOCK_APPROVED_CLABE } from "../../../../packages/postgres/test/integration/support/startup.js";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { createOrderAccess } from "../../src/pagaqr/access";
import { startPayments, type Payments } from "../../src/pagaqr/compose";
import { createPaymentHandlers } from "../../src/pagaqr/handlers";
import { PaymentsUnavailable } from "../../src/pagaqr/loader";
import { catalog } from "../../src/store/catalog";
import { createOrderRoutes } from "../../src/store/order-routes";
import { createOrderService } from "../../src/store/order-service";
import { createOrderSnapshotPort } from "../../src/store/order-snapshot";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";
import { expectContract } from "../support/checkout-contract";

const ORIGIN = "http://localhost:3000";
let db: IsolatedDatabase;
let pey: PeyMock;
let payments: Payments | undefined;

beforeEach(async () => {
  db = await isolatedDatabase();
  pey = await startPeyMock();
});

afterEach(async () => {
  await payments?.pool.end();
  payments = undefined;
  await pey.close();
  await db.dispose();
});

/** The store as Next mounts it: its order routes and the payment handlers over one composition. */
async function store() {
  const repository = createPostgresOrderRepository(db.pool);
  const service = createOrderService(repository, catalog);
  payments = await startPayments(
    {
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
    },
    {
      orders: createOrderSnapshotPort(repository),
      authorizeOrderAccess: createOrderAccess((id) => service.ownerOf(id)),
      migrateStore,
    },
  );
  const composed = payments;
  const handlers = createPaymentHandlers({ get: () => Promise.resolve(composed) });
  const orders = createOrderRoutes(service);
  /** A buyer with their own session, creating orders through the store route. */
  const buyer = async () => {
    const created = await orders.POST(
      new Request(ORIGIN + "/api/store/orders", {
        method: "POST",
        headers: { "content-type": "application/json", Origin: ORIGIN },
        body: JSON.stringify({ items: [{ productId: "taza-barro", quantity: 1 }] }),
      }),
    );
    const cookie = (created.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    const order = (await created.json()) as { id: string; version: number };
    const charge = (body: object, origin = ORIGIN, as = cookie) =>
      handlers.charge(
        new Request(ORIGIN + "/api/pagaqr/charge", {
          method: "POST",
          headers: { "content-type": "application/json", Origin: origin, cookie: as },
          body: JSON.stringify({ orderId: order.id, orderVersion: order.version, ...body }),
        }),
      );
    const read = (kind: "status" | "qr", as = cookie) =>
      handlers[kind](
        new Request(`${ORIGIN}/api/pagaqr/orders/${order.id}/${kind}`, { headers: { cookie: as } }),
        {
          params: Promise.resolve({ orderId: order.id }),
        },
      );
    const change = (body: object) =>
      orders.PATCH(
        new Request(`${ORIGIN}/api/store/orders/${order.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json", Origin: ORIGIN, cookie },
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ orderId: order.id }) },
      );
    return { order, cookie, charge, read, change };
  };
  return { buyer, handlers };
}

// Acceptance: the mounted routes answer exactly what the checkout consumes.
test("answers the buyer checkout exactly as its contract says", async () => {
  const { buyer } = await store();
  const alice = await buyer();
  const bob = await buyer();
  await expectContract(await alice.read("status"), "status-pending");
  await expectContract(await alice.read("qr"), "qr-order-not-found");
  await expectContract(await alice.charge({ channel: "qr", extra: 1 }), "charge-invalid-request");
  await expectContract(await alice.charge({ channel: "qr" }, "http://evil.example"), "charge-forbidden");
  await expectContract(await alice.charge({ channel: "qr" }, ORIGIN, bob.cookie), "charge-order-not-found");
  await expectContract(await alice.charge({ channel: "qr", orderVersion: 9 }), "charge-order-changed");
  await expectContract(await alice.charge({ channel: "qr" }), "charge-qr");
  await expectContract(await alice.read("status"), "status-charge-issued-qr");
  await expectContract(await alice.read("status", bob.cookie), "status-order-not-found");
  await expectContract(await alice.read("qr"), "qr-image");
  await expectContract(await alice.charge({ channel: "push", phone: "5511223344" }), "charge-active-attempt");
  await expectContract(await bob.charge({ channel: "push", phone: "5511223344" }), "charge-push-sent");
  expect((await bob.change({ cancel: true })).status).toBe(200);
  await expectContract(await bob.read("status"), "status-cancelled");
  await expectContract(await bob.charge({ channel: "qr", orderVersion: 2 }), "charge-order-cancelled");
});

test("serves the same QR with and without a cache-busting parameter", async () => {
  const { buyer, handlers } = await store();
  const alice = await buyer();
  expect((await alice.charge({ channel: "qr" })).status).toBe(201);
  const image = (query: string) =>
    handlers.qr(
      new Request(`${ORIGIN}/api/pagaqr/orders/${alice.order.id}/qr${query}`, {
        headers: { cookie: alice.cookie },
      }),
      {
        params: Promise.resolve({ orderId: alice.order.id }),
      },
    );
  const [plain, busted] = [await image(""), await image("?r=2")];
  expect(Buffer.from(await busted.arrayBuffer())).toEqual(Buffer.from(await plain.arrayBuffer()));
  expect(busted.headers.get("X-Content-Type-Options")).toBe("nosniff");
});

test("hands the notice to the SDK with its exact bytes", async () => {
  const { buyer, handlers } = await store();
  const alice = await buyer();
  expect((await alice.charge({ channel: "qr" })).status).toBe(201);
  const [created] = pey.creations();
  if (!created) throw new Error("expected a charge");
  const notice = await pey.prepareWebhook(pey.pay(created.id).transactionId);
  const tampered = notice.body.replace(/.$/, (c) => (c === "}" ? " }" : "}"));
  // Every table the payment writes, as it was before the tampered notice.
  const tables = [
    "pagaqr_events",
    "pagaqr_attempts",
    "pagaqr_confirmations",
    "pagaqr_incidents",
    "pagaqr_fulfillments",
  ];
  const rows = async () =>
    Promise.all(
      tables.map(
        async (t) => (await db.pool.query<Record<string, unknown>>(`SELECT * FROM ${t} ORDER BY 1`)).rows,
      ),
    );
  const before = await rows();
  const refused = await handlers.notice(
    new Request(ORIGIN + "/api/pagaqr/webhooks/pey", {
      method: "POST",
      headers: notice.headers,
      body: tampered,
    }),
  );
  expect(refused.status).toBe(401);
  expect(await rows()).toEqual(before);
  expect(await (await alice.read("status")).json()).toEqual({ state: "charge_issued", channel: "qr" });
  const accepted = await handlers.notice(
    new Request(ORIGIN + "/api/pagaqr/webhooks/pey", {
      method: "POST",
      headers: notice.headers,
      body: notice.body,
    }),
  );
  expect(accepted.status).toBeLessThan(300);
  expect(await (await alice.read("status")).json()).toEqual({ state: "paid" });
  const confirmations = await db.pool.query("SELECT count(*)::int AS n FROM pagaqr_confirmations");
  expect(confirmations.rows[0]).toEqual({ n: 1 });
});

test("answers unavailable while the payments cannot start", async () => {
  const handlers = createPaymentHandlers({
    get: () => Promise.reject(new PaymentsUnavailable(["DATABASE_URL: missing"])),
  });
  const request = new Request(ORIGIN + "/api/pagaqr/charge", { method: "POST" });
  // A route must answer, never throw: an unhandled error would reach the buyer as a broken page.
  const response = await handlers.charge(request).catch(() => undefined);
  expect(response?.status).toBe(503);
  if (response) await expectContract(response, "charge-unavailable");
});
