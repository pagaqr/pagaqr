import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import type { OrderTimelineEntry } from "pagaqr";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { MOCK_APPROVED_CLABE } from "../../../../packages/postgres/test/integration/support/startup.js";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { ORDER_TERMS_VERSION } from "../../src/order-terms";
import { createOrderAccess } from "../../src/pagaqr/access";
import { startPayments, type Payments, type StoreSide } from "../../src/pagaqr/compose";
import { createCronHandler } from "../../src/pagaqr/cron";
import { createPaymentHandlers } from "../../src/pagaqr/handlers";
import { PaymentsUnavailable } from "../../src/pagaqr/loader";
import * as telemetry from "../../src/pagaqr/telemetry";
import { catalog, catalogFor, TEST_CHARGE_PRODUCT } from "../../src/store/catalog";
import { createOrderRoutes } from "../../src/store/order-routes";
import { createOrderService } from "../../src/store/order-service";
import { createOrderSnapshotPort } from "../../src/store/order-snapshot";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";
import { expectContract } from "../support/checkout-contract";

const ORIGIN = "http://localhost:3000";
let db: IsolatedDatabase;
let pey: PeyMock;
let payments: Payments | undefined;
let peyNow: number;
let storeNow: number;

beforeEach(async () => {
  db = await isolatedDatabase();
  peyNow = Date.now();
  storeNow = peyNow;
  pey = await startPeyMock({ clock: () => peyNow });
});

afterEach(async () => {
  await payments?.pool.end();
  payments = undefined;
  await pey.close();
  await db.dispose();
});

/** The store as Next mounts it: its order routes and the payment handlers over one composition. */
async function store(catalogue = catalog, requireConsent = false, policy: Partial<StoreSide> = {}) {
  const repository = createPostgresOrderRepository(db.pool);
  const service = createOrderService(repository, catalogue);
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
      ...{ requireConsent, ...policy },
      clock: { now: () => new Date(storeNow) },
    },
  );
  const composed = payments;
  const handlers = createPaymentHandlers(
    { get: () => Promise.resolve(composed) },
    { logger: composed.logger },
  );
  const orders = createOrderRoutes(service);
  /** A buyer with their own session, creating orders through the store route. */
  const buyer = async (productId = "taza-barro", accept = true) => {
    const created = await orders.POST(
      new Request(ORIGIN + "/api/store/orders", {
        method: "POST",
        headers: { "content-type": "application/json", Origin: ORIGIN },
        body: JSON.stringify({
          items: [{ productId, quantity: 1 }],
          ...(accept
            ? {
                acceptedOffer: {
                  termsVersion: ORDER_TERMS_VERSION,
                  totalCentavos: catalogue.find(productId)?.priceCentavos ?? 0,
                },
              }
            : {}),
        }),
      }),
    );
    const cookie = (created.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    const order = (await created.json()) as { id: string; version: number; totalCentavos: number };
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
  const cron = createCronHandler({
    loader: { get: () => Promise.resolve(composed) },
    secret: () => composed.cronSecret,
    fulfill: (orderId) => repository.markFulfilled(orderId),
  });
  const runCron = () =>
    cron(
      new Request(ORIGIN + "/api/pagaqr/cron", {
        headers: { authorization: `Bearer ${composed.cronSecret}` },
      }),
    );
  return { buyer, handlers, runCron, orders };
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
    "pagaqr_order_timeline",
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

function timelineRequest(id: string, cookie: string) {
  return new Request(`${ORIGIN}/api/pagaqr/orders/${id}/timeline`, { headers: { cookie } });
}

const orderContext = (orderId: string) => ({ params: Promise.resolve({ orderId }) });

async function payLatest(handlers: ReturnType<typeof createPaymentHandlers>) {
  const charge = pey.creations().at(-1);
  if (!charge) throw new Error("expected a charge");
  const { transactionId } = pey.pay(charge.id);
  const { headers, body } = await pey.prepareWebhook(transactionId);
  const notify = () =>
    handlers.notice(
      new Request(ORIGIN + "/api/pagaqr/webhooks/pey", {
        method: "POST",
        headers,
        body,
      }),
    );
  return { transactionId, notify };
}

const eventLines = (body: string) =>
  body
    .trim()
    .split("\n")
    .slice(2)
    .map((line) => line.split(" · ").slice(1).join(" · "));

test("shows one payment and delivery in the buyer timeline", async () => {
  const { buyer, handlers, runCron } = await store();
  const alice = await buyer();
  expect(handlers.timeline).toBeTypeOf("function");
  expect((await alice.charge({ channel: "qr" })).status).toBe(201);
  const { transactionId, notify } = await payLatest(handlers);
  expect((await notify()).status).toBe(200);
  expect((await runCron()).status).toBe(200);
  const view = () =>
    handlers.timeline(timelineRequest(alice.order.id, alice.cookie), orderContext(alice.order.id));
  const response = await view();
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  const body = await response.text();
  expect(eventLines(body)).toEqual([
    "Intento reservado · QR · $85.00 MXN · versión 1",
    "Cobro emitido",
    "Pago confirmado · $85.00 MXN",
    "En cola de entrega",
    "Entrega acusada",
  ]);
  expect(body).toContain(new Date(storeNow).toISOString());
  expect(body).not.toContain(transactionId);
  expect((await notify()).status).toBe(200);
  expect(await (await runCron()).json()).toMatchObject({ fulfilled: 0 });
  expect(await (await view()).text()).toBe(body);
  expect((await db.pool.query("SELECT count(*)::int AS n FROM pagaqr_confirmations")).rows).toEqual([
    { n: 1 },
  ]);
});

test("hides the timeline from another buyer just like an unknown order", async () => {
  const { buyer, handlers } = await store();
  const alice = await buyer();
  const bob = await buyer();
  expect(handlers.timeline).toBeTypeOf("function");
  expect((await alice.charge({ channel: "qr" })).status).toBe(201);
  const other = await handlers.timeline(
    timelineRequest(alice.order.id, bob.cookie),
    orderContext(alice.order.id),
  );
  const absent = "AAAAAAAAAAAAAAAAAAAAAA";
  const missing = await handlers.timeline(timelineRequest(absent, bob.cookie), orderContext(absent));
  expect(other.status).toBe(404);
  expect(missing.status).toBe(404);
  expect(await other.text()).toBe(await missing.text());
  expect(other.headers.get("Cache-Control")).toBe("private, no-store");
});

test("traces an order edit before another payment is requested", async () => {
  const { buyer, handlers } = await store();
  const alice = await buyer();
  expect((await alice.charge({ channel: "qr" })).status).toBe(201);
  const view = async (shopper = alice) =>
    eventLines(
      await (
        await handlers.timeline(
          timelineRequest(shopper.order.id, shopper.cookie),
          orderContext(shopper.order.id),
        )
      ).text(),
    );
  expect((await alice.change({ items: [{ productId: "taza-barro", quantity: 1 }] })).status).toBe(200);
  expect(await view()).toEqual(["Intento reservado · QR · $85.00 MXN · versión 1", "Cobro emitido"]);
  expect((await alice.change({ items: [{ productId: "taza-barro", quantity: 2 }] })).status).toBe(200);
  expect(await view()).toEqual([
    "Intento reservado · QR · $85.00 MXN · versión 1",
    "Cobro emitido",
    "Intento cancelado · order_changed",
  ]);

  await expectContract(await alice.charge({ channel: "qr", orderVersion: 2 }), "charge-order-changed");
  const replacement = await buyer();
  expect((await replacement.charge({ channel: "qr" })).status).toBe(201);
  await db.pool.query(`
    ALTER TABLE pagaqr_order_timeline ADD CONSTRAINT reject_cancellation CHECK (reason <> 'order_cancelled')
  `);
  await expect(replacement.change({ cancel: true })).rejects.toMatchObject({
    constraint: "reject_cancellation",
  });
  expect(await (await replacement.read("status")).json()).toEqual({ state: "charge_issued", channel: "qr" });
  await db.pool.query("ALTER TABLE pagaqr_order_timeline DROP CONSTRAINT reject_cancellation");
  expect((await replacement.change({ cancel: true })).status).toBe(200);
  expect((await view(replacement)).at(-1)).toBe("Intento cancelado · order_cancelled");
});

test("shows a late payment as an incident without confirming or delivering", async () => {
  // Put pey a little ahead of the store at issuance. It accepts a payment at the end
  // of its own window, after the store's expiry. Sign the notice close to wall time.
  peyNow -= 599_000;
  storeNow = peyNow - 2_000;
  const { buyer, handlers, runCron } = await store();
  const alice = await buyer();
  expect((await alice.charge({ channel: "qr" })).status).toBe(201);
  peyNow += 599_000;
  storeNow = peyNow;
  const { notify } = await payLatest(handlers);
  expect((await notify()).status).toBe(200);
  expect((await notify()).status).toBe(200);
  expect(await (await runCron()).json()).toMatchObject({ fulfilled: 0 });
  const response = await handlers.timeline(
    timelineRequest(alice.order.id, alice.cookie),
    orderContext(alice.order.id),
  );
  expect(eventLines(await response.text())).toEqual([
    "Intento reservado · QR · $85.00 MXN · versión 1",
    "Cobro emitido",
    "Incidencia registrada · late_payment",
  ]);
  const { rows } = await db.pool.query("SELECT count(*)::int AS n FROM pagaqr_confirmations");
  expect(rows).toEqual([{ n: 0 }]);
});

test("serves a marked reason as literal text", async () => {
  // Exercise the public boundary with a marked reason supplied by a different adapter.
  const { buyer, handlers } = await store();
  const alice = await buyer();
  const entry: OrderTimelineEntry = {
    kind: "incident_recorded",
    occurredAt: new Date(storeNow),
    channel: null,
    amount: null,
    orderVersion: null,
    reason: "Ajuste <b>literal</b>" as OrderTimelineEntry["reason"],
  };
  if (!payments) throw new Error("expected the shop");
  const replacement: Payments = {
    ...payments,
    sdk: { ...payments.sdk, getOrderTimeline: () => Promise.resolve([entry]) },
  };
  const { timeline } = createPaymentHandlers({ get: () => Promise.resolve(replacement) });
  expect(handlers.timeline).toBeTypeOf("function");
  const response = await timeline(
    timelineRequest(alice.order.id, alice.cookie),
    orderContext(alice.order.id),
  );
  expect(response.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
  expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(await response.text()).toContain("Ajuste <b>literal</b>");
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

test("observes valid attempts, rejected input and authenticated notices at the mounted payment boundary", async () => {
  using write = vi.spyOn(telemetry, "writeDemoTelemetry").mockImplementation(() => undefined);
  const { buyer, handlers: endpoints } = await store();
  const shopper = await buyer();
  const charge = (input: unknown, origin = ORIGIN) =>
    endpoints.charge(
      new Request(ORIGIN + "/api/pagaqr/charge", {
        method: "POST",
        headers: { "content-type": "application/json", Origin: origin, cookie: shopper.cookie },
        body: JSON.stringify(input),
      }),
    );
  const paymentInput = { orderId: shopper.order.id, orderVersion: shopper.order.version, channel: "qr" };
  expect((await charge(paymentInput, "http://foreign.example.test")).status).toBe(403);
  expect((await charge({ ...paymentInput, amount: 1 })).status).toBe(400);
  expect((await charge(paymentInput)).status).toBe(201);
  const [created] = pey.creations();
  if (!created) throw new Error("No synthetic payment");
  const notice = await pey.prepareWebhook(pey.pay(created.id).transactionId);
  const request = new Request(ORIGIN + "/api/pagaqr/webhooks/pey", {
    method: "POST",
    headers: { ...notice.headers, "content-type": "application/json" },
    body: notice.body,
  });
  expect((await endpoints.notice(request)).status).toBe(200);
  const entries = write.mock.calls.map(([entry]) => entry);
  expect(entries.map(({ event }) => event)).toEqual([
    "charge_requested",
    "charge_origin_refused",
    "charge_requested",
    "charge_input_refused",
    "charge_requested",
    "notice_authenticated",
    "notice_http_result",
  ]);
  expect(entries.every((entry) => entry.occurredAt === new Date(storeNow).toISOString())).toBe(true);
  for (const trap of [notice.body, pey.apiKey, shopper.cookie, shopper.order.id]) {
    expect(JSON.stringify(entries)).not.toContain(trap);
  }
});

test("creates and confirms the one-cent catalog product in the test store", async () => {
  const { buyer, handlers } = await store(catalogFor("test"));
  const shopper = await buyer(TEST_CHARGE_PRODUCT.id);
  expect(shopper.order.totalCentavos).toBe(1);
  expect((await shopper.charge({ channel: "qr" })).status).toBe(201);
  expect(
    pey
      .requests()
      .filter((request) => request.method === "POST" && request.path === "/codi/qr")
      .map((request) => request.amountLiteral),
  ).toEqual(["0.01"]);
  const [created] = pey.creations();
  if (!created) throw new Error("The simulated gateway did not record the charge");
  const payment = pey.pay(created.id);
  const notice = await pey.prepareWebhook(payment.transactionId);
  const notify = () =>
    handlers.notice(
      new Request(ORIGIN + "/api/pagaqr/webhooks/pey", {
        method: "POST",
        headers: { ...notice.headers, "content-type": "application/json" },
        body: notice.body,
      }),
    );
  expect((await notify()).status).toBe(200);
  expect((await notify()).status).toBe(200);
  expect(await (await shopper.read("status")).json()).toEqual({ state: "paid" });
  expect(
    (await db.pool.query("SELECT amount FROM pagaqr_confirmations WHERE order_id = $1", [shopper.order.id]))
      .rows,
  ).toEqual([{ amount: "1" }]);
});

const OPACITY_MARGIN_MS = 5;
const OPACITY_CONTROL_MS = 20;

function timingSummary(samples: readonly number[]) {
  const sorted = [...samples].sort((left, right) => left - right);
  const quantile = (fraction: number) => {
    const index = (sorted.length - 1) * fraction;
    const lowerIndex = Math.floor(index);
    const lower = sorted[lowerIndex];
    const upper = sorted[Math.ceil(index)];
    if (lower === undefined || upper === undefined) throw new Error("Missing timing samples");
    return lower + (upper - lower) * (index - lowerIndex);
  };
  return { medianMs: quantile(0.5), iqrMs: quantile(0.75) - quantile(0.25) };
}

function orderOpacity(pairs: readonly { missingMs: number; foreignMs: number }[]) {
  const delta = timingSummary(pairs.map(({ missingMs, foreignMs }) => foreignMs - missingMs));
  return {
    missing: timingSummary(pairs.map(({ missingMs }) => missingMs)),
    foreign: timingSummary(pairs.map(({ foreignMs }) => foreignMs)),
    delta,
    equivalent: Math.abs(delta.medianMs) <= OPACITY_MARGIN_MS,
  };
}

test("measures indistinguishable order responses with mixed local samples", async () => {
  const { buyer, handlers } = await store();
  const foreignId = (await buyer()).order.id;
  const { cookie } = await buyer();
  const missingId = "AAAAAAAAAAAAAAAAAAAAAA";
  const observe = async (orderId: string) => {
    const request = new Request(`${ORIGIN}/api/pagaqr/orders/${orderId}/status`, { headers: { cookie } });
    const context = { params: Promise.resolve({ orderId }) };
    const started = performance.now();
    const response = await handlers.status(request, context);
    const observed = {
      status: response.status,
      headers: [...response.headers.entries()],
      body: await response.text(),
    };
    return { observed, elapsed: performance.now() - started };
  };

  const warmupPairs = 2;
  const measuredPairs = 12;
  const pairs: { missingMs: number; foreignMs: number }[] = [];
  for (let index = 0; index < warmupPairs + measuredPairs; index++) {
    // Alternate the order so the first request in a pair does not always belong to the same class.
    const missingFirst = index % 2 === 0;
    const first = await observe(missingFirst ? missingId : foreignId);
    const second = await observe(missingFirst ? foreignId : missingId);
    const [missing, foreign] = missingFirst ? [first, second] : [second, first];
    expect(missing.observed.status).toBe(404);
    expect(foreign.observed).toEqual(missing.observed);
    if (index >= warmupPairs) pairs.push({ missingMs: missing.elapsed, foreignMs: foreign.elapsed });
  }

  const observed = orderOpacity(pairs);
  const contrast = orderOpacity(
    pairs.map(({ missingMs, foreignMs }) => ({ missingMs, foreignMs: foreignMs + OPACITY_CONTROL_MS })),
  );
  console.info(
    "Local order opacity diagnostic",
    JSON.stringify({
      pairs: pairs.length,
      marginMs: OPACITY_MARGIN_MS,
      controlShiftMs: OPACITY_CONTROL_MS,
      observed,
      contrast,
    }),
  );
  expect(observed.equivalent).toBe(true);
  expect(contrast.delta.medianMs - observed.delta.medianMs).toBeCloseTo(OPACITY_CONTROL_MS);
  expect(contrast.equivalent).toBe(false);
});

test("uses the displayed catalog quantities and prices for the exact payment amount", async () => {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { default: ProductPage } = await import("../../src/app/producto/[productId]/page");
  const { formatMXN } = await import("../../src/store/money");
  const { orders, handlers } = await store();
  const items = [
    { productId: "taza-barro", quantity: 2 },
    { productId: "cafe-chiapas", quantity: 1 },
  ];
  const offeredPrices = { "taza-barro": 8500, "cafe-chiapas": 18500 } as const;
  for (const { productId } of items) {
    const html = renderToStaticMarkup(await ProductPage({ params: Promise.resolve({ productId }) }));
    expect(html).toContain(formatMXN(offeredPrices[productId as keyof typeof offeredPrices]));
  }
  const post = (body: object) =>
    orders.POST(
      new Request(ORIGIN + "/api/store/orders", {
        method: "POST",
        headers: { Origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  expect((await post({ items, totalCentavos: 1 })).status).toBe(400);
  expect(pey.creations()).toEqual([]);
  const response = await post({
    items,
    acceptedOffer: { termsVersion: ORDER_TERMS_VERSION, totalCentavos: 35500 },
  });
  expect(response.status).toBe(201);
  const order = (await response.json()) as {
    id: string;
    totalCentavos: number;
    version: number;
    lines: unknown;
  };
  expect(order.lines).toMatchObject([
    { productId: "taza-barro", quantity: 2, unitPriceCentavos: 8500, subtotalCentavos: 17000 },
    { productId: "cafe-chiapas", quantity: 1, unitPriceCentavos: 18500, subtotalCentavos: 18500 },
  ]);
  expect(order.totalCentavos).toBe(35500);
  const cookie = (response.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  const charge = await handlers.charge(
    new Request(ORIGIN + "/api/pagaqr/charge", {
      method: "POST",
      headers: { Origin: ORIGIN, "content-type": "application/json", cookie },
      body: JSON.stringify({ orderId: order.id, orderVersion: order.version, channel: "qr" }),
    }),
  );
  expect(charge.status).toBe(201);
  expect(pey.requests().filter(({ method, path }) => method === "POST" && path === "/codi/qr")).toMatchObject(
    [{ amountLiteral: "355.00" }],
  );
});

test("checks the available current phone notice before recording consent or sending a push", async () => {
  const { buyer, handlers } = await store(catalog, true);
  const shopper = await buyer();
  const other = await buyer();
  const { PRIVACY_NOTICE_VERSION: version } = await import("../../src/pagaqr/privacy-notice");
  const send = (notice?: string, cookie = shopper.cookie) =>
    handlers.charge(
      new Request(ORIGIN + "/api/pagaqr/charge", {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          cookie,
          "content-type": "application/json",
          ...(notice === undefined ? {} : { "x-pagaqr-privacy-notice": notice }),
        },
        body: JSON.stringify({
          orderId: shopper.order.id,
          orderVersion: shopper.order.version,
          channel: "push",
          phone: "5510100101",
        }),
      }),
    );
  const posts = () => pey.requests().filter(({ method, path }) => method === "POST" && path === "/codi/pn");
  const consents = async () =>
    (
      await db.pool.query<{
        order_id: string;
        order_version: number;
        purpose: string;
        notice_version: string;
        consented_at: Date;
      }>("SELECT order_id, order_version, purpose, notice_version, consented_at FROM store_privacy_consents")
    ).rows;
  const expectNoConsentOrPush = async (response: Response, expectedStatus: number) => {
    expect(response.status).toBe(expectedStatus);
    expect(await consents()).toEqual([]);
    expect(posts()).toEqual([]);
  };
  await expectNoConsentOrPush(await send(version, other.cookie), 404);
  await expectNoConsentOrPush(await send(version), 400);
  await db.pool.query("INSERT INTO store_privacy_notices VALUES ($1, $2, $3)", [
    shopper.order.id,
    "previous-version",
    new Date(storeNow),
  ]);
  await expectNoConsentOrPush(await send("previous-version"), 400);
  await db.pool.query("INSERT INTO store_privacy_notices VALUES ($1, $2, $3)", [
    shopper.order.id,
    version,
    new Date(storeNow + 1_000),
  ]);
  await expectNoConsentOrPush(await send(version), 400);
  await db.pool.query(
    "UPDATE store_privacy_notices SET available_at = $3 WHERE order_id = $1 AND notice_version = $2",
    [shopper.order.id, version, new Date(storeNow)],
  );
  await expectNoConsentOrPush(await send(), 400);
  expect((await send(version)).status).toBe(202);
  expect(posts()).toHaveLength(1);
  expect(await consents()).toEqual([
    {
      order_id: shopper.order.id,
      order_version: shopper.order.version,
      purpose: "send_order_charge",
      notice_version: version,
      consented_at: new Date(storeNow),
    },
  ]);
  expect(
    (
      await db.pool.query(
        "SELECT notice_version FROM store_privacy_notices WHERE order_id=$1 ORDER BY notice_version",
        [shopper.order.id],
      )
    ).rows,
  ).toEqual([{ notice_version: version }, { notice_version: "previous-version" }]);
  expect((await other.charge({ channel: "qr" })).status).toBe(201);
});

test("withdraws phone use prospectively without erasing prior consent", async () => {
  const { createHash, randomUUID } = await import("node:crypto");
  const { toOrderId } = await import("../../src/store/order-id");
  const { readBuyerSession } = await import("../../src/store/buyer-session");
  const { PRIVACY_NOTICE_VERSION: version } = await import("../../src/pagaqr/privacy-notice");
  const operations = await import("../../src/store/privacy-blocks");
  const { buyer, handlers } = await store(catalog, true);
  const shopper = await buyer();
  const orderId = toOrderId(shopper.order.id);
  const session = readBuyerSession(shopper.cookie);
  if (!orderId || !session) throw new Error("No fixture buyer");
  const at = new Date(storeNow);
  await db.pool.query("INSERT INTO store_privacy_notices VALUES ($1, $2, $3)", [orderId, version, at]);
  const send = () =>
    handlers.charge(
      new Request(ORIGIN + "/api/pagaqr/charge", {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          cookie: shopper.cookie,
          "content-type": "application/json",
          "x-pagaqr-privacy-notice": version,
        },
        body: JSON.stringify({ orderId, orderVersion: 1, channel: "push", phone: "5510100101" }),
      }),
    );
  expect((await send()).status).toBe(202);
  const endUse = Reflect.get(operations, "stopPhoneUse") as (
    pool: typeof db.pool,
    input: { orderId: typeof orderId; caseId: string; verifiedOwner: string; reason: "revocation"; at: Date },
  ) => Promise<boolean>;
  expect(endUse).toBeTypeOf("function");
  const decision = { orderId, caseId: randomUUID(), reason: "revocation" as const, at };
  expect(await endUse(db.pool, { ...decision, verifiedOwner: "0".repeat(64) })).toBe(false);
  expect(
    await endUse(db.pool, { ...decision, verifiedOwner: createHash("sha256").update(session).digest("hex") }),
  ).toBe(true);
  expect((await send()).status).toBe(400);
  expect(pey.requests().filter(({ method, path }) => method === "POST" && path === "/codi/pn")).toHaveLength(
    1,
  );
  expect(
    (await db.pool.query("SELECT consented_at FROM store_privacy_consents WHERE order_id=$1", [orderId]))
      .rows,
  ).toEqual([{ consented_at: at }]);
  expect(
    (
      await db.pool.query(
        "SELECT case_id, reason, stopped_at FROM store_privacy_use_stops WHERE order_id=$1",
        [orderId],
      )
    ).rows,
  ).toEqual([{ case_id: decision.caseId, reason: "revocation", stopped_at: at }]);
});

test("refuses a charge without acceptance of the current offer", async () => {
  using write = vi.spyOn(telemetry, "writeDemoTelemetry").mockImplementation(() => undefined);
  const { buyer } = await store();
  const draft = await buyer("taza-barro", false);
  expect((await draft.read("status")).status).toBe(200);
  await expectContract(await draft.charge({ channel: "qr" }), "charge-order-changed");
  const edited = await buyer();
  expect((await edited.change({ items: [{ productId: "taza-barro", quantity: 2 }] })).status).toBe(200);
  await expectContract(await edited.charge({ channel: "qr", orderVersion: 2 }), "charge-order-changed");
  expect(pey.creations()).toEqual([]);
  const rejected = write.mock.calls
    .map(([entry]) => entry)
    .filter(({ event }) => event === "order_acceptance_required");
  expect(rejected.map(({ fields }) => fields)).toEqual([{}, {}]);
  expect(JSON.stringify(rejected)).not.toContain(draft.order.id);
  const accepted = await buyer();
  const { rows } = await db.pool.query<{ acceptance: unknown }>(
    "SELECT acceptance FROM store_orders WHERE order_id = $1",
    [accepted.order.id],
  );
  expect(rows).toMatchObject([
    { acceptance: { orderVersion: accepted.order.version, totalCentavos: accepted.order.totalCentavos } },
  ]);
  await expectContract(await accepted.charge({ channel: "qr" }), "charge-qr");
  expect(pey.creations()).toHaveLength(1);
});

test("refuses to start the demo when the test bank account returns 404", async () => {
  const path = "/bank-account/" + pey.bankAccountId;
  pey.script("GET", path, [{ kind: "respond", status: 404 }]);
  await expect(store()).rejects.toMatchObject({ codes: ["bank_account_unavailable"] });
  expect(pey.requests()).toContainEqual({ method: "GET", path });
});

test("rejects reservation when the merchant risk review holds the order", async () => {
  await db.pool.query(
    "CREATE TABLE synthetic_risk_review (order_id text PRIMARY KEY, version int NOT NULL, decided_at timestamptz NOT NULL)",
  );
  const { buyer } = await store(catalog, false, {
    async authorizePaymentRisk(client, snapshot, at) {
      if (Number(snapshot.total) < 10_000) return true;
      await client.query("INSERT INTO synthetic_risk_review VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [
        snapshot.orderId,
        snapshot.version,
        at,
      ]);
      return false;
    },
  });
  const shopper = await buyer("cafe-chiapas");
  await expectContract(await shopper.charge({ channel: "qr" }), "charge-order-changed");
  expect(pey.requests().filter(({ method, path }) => method === "POST" && path === "/codi/qr")).toEqual([]);
  expect((await db.pool.query("SELECT * FROM synthetic_risk_review")).rows).toEqual([
    { order_id: shopper.order.id, version: shopper.order.version, decided_at: new Date(storeNow) },
  ]);
  await expectContract(await (await buyer("taza-barro")).charge({ channel: "qr" }), "charge-qr");
});
