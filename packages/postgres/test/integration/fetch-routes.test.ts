import { createHash } from "node:crypto";
import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import {
  centavosSinValidar,
  createSafeLogger,
  type OrderId,
  type OrderSnapshot,
  type SafeLogEntry,
  type SafeLogger,
} from "pagaqr";
import { createPagaqr } from "pagaqr/app";
import * as fetchSdk from "pagaqr/fetch";
import { createPeyGateway } from "pagaqr/pey";
import { Webhook } from "standardwebhooks";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { createInstanceQrStore } from "../../../pagaqr/src/adapters/fetch/qr-store.js";
import { createInstancePhoneCounter } from "../../../pagaqr/src/adapters/fetch/session-phones.js";
import { createPostgresPersistence, createPostgresQrStore, migrate } from "../../src/index.js";
import { fixtureStartup, MOCK_APPROVED_CLABE } from "./support/startup.js";
const ORIGIN = "https://shop.example.test";
const ORDER = "order-1";
const OTHER = "order-2";
const QR_CHARGE = { orderId: ORDER, orderVersion: 1, channel: "qr" } as const;
const SESSION = "synthetic-session";
let db: IsolatedDatabase | undefined;
let mock: PeyMock | undefined;
let nowMs: number;
const startupOffsets = new Set<number>();
let events: { name: string; fields: Readonly<Record<string, string | number | boolean>> }[];

beforeEach(async () => {
  nowMs = Date.parse("2026-12-02T12:00:00Z");
  events = [];
  startupOffsets.clear();
  db = await isolatedDatabase();
  await migrate(db.pool);
  mock = await startPeyMock({ clock: () => nowMs });
});

afterEach(async () => {
  try {
    await mock?.close();
  } finally {
    await db?.dispose();
    mock = undefined;
    db = undefined;
  }
});

function gatewayMock() {
  if (!mock) throw new Error("The gateway fixture was not opened");
  return mock;
}

function operationRequests() {
  return gatewayMock()
    .requests()
    .filter((_request, index) => !startupOffsets.has(index));
}

function order(id: string, version = 1): OrderSnapshot {
  return { orderId: id as OrderId, version, total: centavosSinValidar(15000), cancelled: false };
}

async function setup(
  overrides: Partial<fetchSdk.FetchRoutesOptions> = {},
  snapshots = new Map([ORDER, OTHER].map((id) => [id, order(id)])),
  settings: { chargesEnabled?: boolean; transport?: typeof fetch; sdkLogger?: SafeLogger } = {},
) {
  expect(typeof fetchSdk.createFetchRoutes).toBe("function");
  const pey = gatewayMock();
  if (!db) throw new Error("The database fixture was not opened");
  const logger =
    settings.sdkLogger ?? createSafeLogger(({ event, fields }) => events.push({ name: event, fields }));
  const clock = { now: () => new Date(nowMs) };
  const startupOffset = pey.requests().length;
  const pagaqr = await createPagaqr({
    startup: fixtureStartup(pey),
    config: {
      environment: "test",
      gatewayBaseUrl: pey.baseUrl,
      webhookSecrets: [pey.webhookSecret],
      bankAccountId: pey.bankAccountId,
      approvedClabe: MOCK_APPROVED_CLABE,
      qrExpirationSeconds: 600,
      pushExpirationSeconds: 600,
    },
    verifyNotice: fetchSdk.createNoticeVerifier([pey.webhookSecret]),
    gateway: createPeyGateway({
      baseUrl: pey.baseUrl,
      apiKey: pey.apiKey,
      bankAccountId: pey.bankAccountId,
      ...(settings.transport ? { fetch: settings.transport } : {}),
    }),
    persistence: createPostgresPersistence(db.pool),
    orders: { getOrderSnapshot: (id) => Promise.resolve(snapshots.get(id)) },
    store: { bankAccountId: pey.bankAccountId, apiKeyId: pey.apiKeyId },
    clock,
    logger,
    phoneKeySecret: "synthetic-phone-hmac-fixture-key-1234567890",
    limits: { chargesEnabled: settings.chargesEnabled ?? true },
  });
  expect(pey.requests().slice(startupOffset)).toEqual([
    { method: "GET", path: "/bank-account/" + pey.bankAccountId },
  ]);
  startupOffsets.add(startupOffset);
  const routes = fetchSdk.createFetchRoutes(pagaqr, {
    storeOrigin: ORIGIN,
    authorizeOrderAccess: () => ({ sessionId: SESSION }),
    logger,
    clock,
    ...overrides,
  });
  return { ...routes, pagaqr };
}

function chargeRequest(body: unknown = QR_CHARGE, origin: string | null = ORIGIN, method = "POST") {
  const headers = new Headers({ "content-type": "application/json" });
  if (origin !== null) headers.set("Origin", origin);
  return new Request(ORIGIN + "/api/pagaqr/charge", {
    method,
    headers,
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
}

test("rejects a charge without the store origin", async () => {
  const response = await (await setup()).charge(chargeRequest(QR_CHARGE, null));
  expect(response.status).toBe(403);
  expect(operationRequests()).toEqual([]);
});

test("accepts only POST from the exact store origin", async () => {
  const routes = await setup();
  const wrongMethod = await routes.charge(chargeRequest(QR_CHARGE, ORIGIN, "GET"));
  expect(wrongMethod.status).toBe(405);
  expect(wrongMethod.headers.get("Allow")).toBe("POST");
  for (const origin of ["https://another.example.test", ORIGIN + ".evil.example.test", "null"]) {
    expect((await routes.charge(chargeRequest(QR_CHARGE, origin))).status).toBe(403);
  }
  expect(operationRequests()).toEqual([]);
  const accepted = await routes.charge(chargeRequest());
  expect(accepted.status).toBe(201);
  expect(await accepted.json()).toMatchObject({ kind: "qr" });
  expect(operationRequests()).toEqual([{ method: "POST", path: "/codi/qr", amountLiteral: "150.00" }]);
});

test("rejects the amount and unknown fields before the gateway", async () => {
  const routes = await setup();
  for (const body of [
    { ...QR_CHARGE, amount: 100 },
    { ...QR_CHARGE, arbitrary: true },
    { ...QR_CHARGE, phone: "5511111111" },
    { orderId: ORDER, orderVersion: 1, channel: "push", phone: "5511111111", amount: 100 },
    { orderId: ORDER, orderVersion: 1, channel: "push", phone: "123" },
    { orderId: ORDER, orderVersion: 1, channel: "push" },
    { orderId: ORDER, channel: "other" },
    { ...QR_CHARGE, orderId: "" },
    ["order-1", "qr"],
    null,
  ]) {
    expect((await routes.charge(chargeRequest(body))).status).toBe(400);
  }
  for (const raw of ["{broken", JSON.stringify(QR_CHARGE).padEnd(4097, " ")]) {
    const response = await routes.charge(
      new Request(ORIGIN + "/api/pagaqr/charge", { method: "POST", headers: { Origin: ORIGIN }, body: raw }),
    );
    expect(response.status).toBe(400);
  }
  expect(operationRequests()).toEqual([]);
});

function query(kind: "status" | "qr" = "status", method = "GET") {
  return new Request(ORIGIN + "/api/pagaqr/" + kind, { method });
}

test("keeps unauthorized orders indistinguishable from missing orders", async () => {
  let otherAuthorized = false;
  const routes = await setup({
    authorizeOrderAccess: (_request, orderId) =>
      orderId !== OTHER || otherAuthorized ? { sessionId: SESSION } : false,
  });
  const deniedCharge = await routes.charge(chargeRequest({ ...QR_CHARGE, orderId: OTHER }));
  const missingCharge = await routes.charge(chargeRequest({ ...QR_CHARGE, orderId: "missing" }));
  expect(deniedCharge.status).toBe(404);
  expect(missingCharge.status).toBe(404);
  expect(await deniedCharge.text()).toBe(await missingCharge.text());
  expect(operationRequests()).toEqual([]);

  expect(typeof routes.status).toBe("function");
  otherAuthorized = true;
  expect((await routes.charge(chargeRequest({ ...QR_CHARGE, orderId: OTHER }))).status).toBe(201);
  expect((await routes.status(query(), OTHER)).status).toBe(200);
  otherAuthorized = false;
  const failed = await routes.status(query(), OTHER);
  const missing = await routes.status(query(), "missing");
  expect(failed.status).toBe(404);
  expect(missing.status).toBe(404);
  expect(await failed.text()).toBe(await missing.text());
  expect(await (await routes.status(query(), " ")).json()).toEqual({ error: "order_not_found" });

  expect((await routes.charge(chargeRequest())).status).toBe(201);
  const reads = operationRequests();
  expect(await (await routes.status(query(), ORDER)).json()).toEqual({
    state: "charge_issued",
    channel: "qr",
  });
  const post = await routes.status(query("status", "POST"), ORDER);
  expect(post.status).toBe(405);
  expect(post.headers.get("Allow")).toBe("GET");
  expect(operationRequests()).toEqual(reads);
});

test("requires the store authorization callback when building the routes", async () => {
  await expect(
    setup({ authorizeOrderAccess: undefined as unknown as fetchSdk.AuthorizeOrderAccess }),
  ).rejects.toThrow("authorizeOrderAccess is required");
});

test("marks successful and unsuccessful responses private and uncached", async () => {
  const routes = await setup();
  const withoutAccess = await setup({ authorizeOrderAccess: () => false });
  const broken = await setup({
    authorizeOrderAccess: () => {
      throw new Error("private fixture error");
    },
  });
  const responses = [
    await routes.charge(chargeRequest(QR_CHARGE, ORIGIN, "GET")),
    await routes.charge(chargeRequest(QR_CHARGE, null)),
    await routes.charge(chargeRequest({ ...QR_CHARGE, amount: 100 })),
    await withoutAccess.charge(chargeRequest()),
    await broken.charge(chargeRequest()),
    await routes.charge(chargeRequest()),
    await routes.status(query(), ORDER),
    await routes.status(query(), "missing"),
    await broken.status(query(), ORDER),
    await routes.charge(chargeRequest()),
  ];
  expect(responses.map(({ status }) => status)).toEqual([405, 403, 400, 404, 503, 201, 200, 404, 503, 409]);
  for (const response of responses) expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await responses[4]?.json()).toEqual({ error: "unavailable" });
});

const PNG_MARKER = Buffer.from("89504e470d0a1a0a", "hex");
const VENDOR_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

test("serves the PNG returned by the gateway through the authenticated route", async () => {
  gatewayMock().script("POST", "/codi/qr", [
    {
      kind: "raw-response",
      status: 201,
      body: JSON.stringify({ id: "fixture-i1", qrString: "alternative text", qrImage: VENDOR_PNG }),
    },
  ]);
  const routes = await setup();
  const charge = await routes.charge(chargeRequest());
  expect(charge.status).toBe(201);
  const result: unknown = await charge.json();
  expect(result).not.toHaveProperty("qrPayload");
  expect(result).not.toHaveProperty("qrImage");
  expect(result).not.toHaveProperty("chargeId");

  expect(typeof routes.qr).toBe("function");
  const requests = operationRequests();
  const image = await routes.qr(query("qr"), ORDER);
  expect(image.status).toBe(200);
  expect(image.headers.get("Content-Type")).toBe("image/png");
  expect(image.headers.get("Cache-Control")).toBe("private, no-store");
  expect(image.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(Buffer.from(await image.arrayBuffer())).toEqual(Buffer.from(VENDOR_PNG, "base64"));
  expect(operationRequests()).toEqual(requests);
});

test("serves a QR created by another routes instance", async () => {
  if (!db) throw new Error("The database fixture was not opened");
  // Two instances of a serverless deployment share the store's database, not their memory.
  const shared = () => createPostgresQrStore(db!.pool, { now: () => new Date(nowMs) });
  const first = await setup({ qrStore: shared() });
  const second = await setup({ qrStore: shared() });
  expect((await first.charge(chargeRequest())).status).toBe(201);
  const image = await second.qr(query("qr"), ORDER);
  expect(image.status).toBe(200);
  expect(image.headers.get("Content-Type")).toBe("image/png");
});

test("draws distinct PNGs from distinct gateway payloads", async () => {
  const routes = await setup();
  // The plain-text image is never served; the safe payload is still renderable.
  gatewayMock().script("POST", "/codi/qr", [
    {
      kind: "raw-response",
      status: 201,
      body: JSON.stringify({
        id: "fixture-text-image",
        qrString: "fallback from a rejected image",
        qrImage: Buffer.from("<svg>invalid image</svg>").toString("base64"),
      }),
    },
  ]);
  const images: Buffer[] = [];
  for (const orderId of [ORDER, OTHER]) {
    expect((await routes.charge(chargeRequest({ ...QR_CHARGE, orderId }))).status).toBe(201);
    const response = await routes.qr(query("qr"), orderId);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const data = Buffer.from(await response.arrayBuffer());
    expect(data.subarray(0, 8)).toEqual(PNG_MARKER);
    expect(data.toString("ascii", 12, 16)).toBe("IHDR");
    expect(data.readUInt32BE(16)).toBeGreaterThan(20);
    images.push(data);
  }
  expect(images[0]).not.toEqual(images[1]);
});

async function replaceQr(advanceMs: number) {
  const snapshots = new Map([[ORDER, order(ORDER)]]);
  const previous = await setup({}, snapshots);
  const fresh = await setup({}, snapshots);
  expect((await previous.charge(chargeRequest())).status).toBe(201);
  expect((await previous.qr(query("qr"), ORDER)).status).toBe(200);
  snapshots.set(ORDER, order(ORDER, 2));
  nowMs += advanceMs;
  expect((await fresh.charge(chargeRequest({ ...QR_CHARGE, orderVersion: 2 }))).status).toBe(201);
  expect((await previous.qr(query("qr"), ORDER)).status).toBe(404);
  expect((await fresh.qr(query("qr"), ORDER)).status).toBe(200);
}

test("never serves a QR from a superseded attempt", async () => {
  await replaceQr(1);
});

test("matches the replacement QR even when attempts share a creation timestamp", async () => {
  await replaceQr(0);
});

test("keeps the replacement QR when the clock moves backwards", async () => {
  await replaceQr(-1);
});

test("uses the same QR response for unauthorized, absent and expired images", async () => {
  let allowed = true;
  const routes = await setup({
    authorizeOrderAccess: (_request, orderId) =>
      !allowed && orderId === ORDER ? false : { sessionId: SESSION },
  });
  expect((await routes.charge(chargeRequest())).status).toBe(201);
  allowed = false;
  const denied = await routes.qr(query("qr"), ORDER);
  const missing = await routes.qr(query("qr"), "missing");
  allowed = true;
  nowMs += 600_000;
  const expired = await routes.qr(query("qr"), ORDER);
  for (const response of [denied, missing, expired]) {
    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ error: "order_not_found" });
  }
  const wrongMethod = await routes.qr(query("qr", "POST"), ORDER);
  expect(wrongMethod.status).toBe(405);
  expect(wrongMethod.headers.get("Allow")).toBe("GET");
});

test("reports the fourth distinct phone and keeps sessions separate", async () => {
  const names = ["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8", "a9", "a10", "b1"];
  const snapshots = new Map(names.map((id) => [id, order(id)]));
  const routes = await setup(
    {
      authorizeOrderAccess: (_request, orderId) => ({
        sessionId: orderId.startsWith("b") ? "session-b" : "session-a",
      }),
    },
    snapshots,
  );
  async function push(id: string, number: number) {
    const phone = "55111110" + String(number).padStart(2, "0");
    const request = chargeRequest({ orderId: id, orderVersion: 1, channel: "push", phone });
    request.headers.set("x-session-id", "untrusted-shared-value");
    const response = await routes.charge(request);
    expect(response.status).toBe(202);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  }
  await push("a1", 1);
  await push("a2", 2);
  await push("a3", 3);
  await push("a4", 3);
  await push("b1", 4);
  expect(events).toEqual([]);
  await push("a5", 4);
  expect(events).toEqual([{ name: "multiple_phones_in_session", fields: {} }]);
  await push("a6", 5);
  expect(events).toHaveLength(1);

  nowMs += 3_600_000;
  await push("a7", 5);
  await push("a8", 6);
  await push("a9", 7);
  expect(events).toHaveLength(1);
  await push("a10", 8);
  expect(events).toEqual([
    { name: "multiple_phones_in_session", fields: {} },
    { name: "multiple_phones_in_session", fields: {} },
  ]);
});

test("passes the verified session to the supplied phone counter", async () => {
  const observed: fetchSdk.SessionPhoneObservation[] = [];
  const routes = await setup({
    authorizeOrderAccess: () => ({ sessionId: "verified-session" }),
    phoneSessions: {
      observe: (input) => {
        observed.push(input);
        return true;
      },
    },
  });
  const request = chargeRequest({ orderId: ORDER, orderVersion: 1, channel: "push", phone: "5511111111" });
  request.headers.set("x-session-id", "caller-supplied");
  expect((await routes.charge(request)).status).toBe(202);
  expect(observed).toEqual([{ sessionId: "verified-session", phone: "5511111111", observedAtMs: nowMs }]);
  expect(events).toEqual([{ name: "multiple_phones_in_session", fields: {} }]);
});

test("rejects a large cloned body while its other branch stays open", async () => {
  const routes = await setup();
  let control: ReadableStreamDefaultController<Uint8Array> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      control = controller;
      controller.enqueue(new Uint8Array(4097));
    },
  });
  const request = new Request(ORIGIN + "/api/pagaqr/charge", {
    method: "POST",
    headers: { Origin: ORIGIN },
    body,
    duplex: "half",
  });
  const retained = request.clone();
  const charge = routes.charge(request);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), 500);
    });
    const response = await Promise.race([charge, timeout]);
    expect(response?.status).toBe(400);
    expect(operationRequests()).toEqual([]);
  } finally {
    clearTimeout(timer);
    control?.close();
    await retained.arrayBuffer();
    await charge;
  }
});

test("accepts a valid charge body at the byte limit", async () => {
  const routes = await setup();
  const request = new Request(ORIGIN + "/api/pagaqr/charge", {
    method: "POST",
    headers: { Origin: ORIGIN },
    body: JSON.stringify(QR_CHARGE).padEnd(4096, " "),
  });
  expect((await routes.charge(request)).status).toBe(201);
});

test("conceals a missing order when the store is paused", async () => {
  const routes = await setup(
    { authorizeOrderAccess: (_request, id) => (id === OTHER ? false : { sessionId: SESSION }) },
    undefined,
    {
      chargesEnabled: false,
    },
  );
  const denied = await routes.charge(chargeRequest({ ...QR_CHARGE, orderId: OTHER }));
  const absent = await routes.charge(chargeRequest({ ...QR_CHARGE, orderId: "missing" }));
  expect(denied.status).toBe(404);
  expect(absent.status).toBe(404);
  expect(await denied.text()).toBe(await absent.text());
  expect(operationRequests()).toEqual([]);
});

test("does not charge an existing order while paused", async () => {
  const routes = await setup({}, undefined, { chargesEnabled: false });
  const response = await routes.charge(chargeRequest());
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "charges_disabled" });
  expect(operationRequests()).toEqual([]);
});

test("renders the payload when the provider PNG has a damaged chunk", async () => {
  const damaged =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jp90AAAAASUVORK5CYII=";
  gatewayMock().script("POST", "/codi/qr", [
    {
      kind: "raw-response",
      status: 201,
      body: JSON.stringify({
        id: "fixture-damaged-png",
        qrString: "QR payload for this charge",
        qrImage: damaged,
      }),
    },
  ]);
  const routes = await setup();
  expect((await routes.charge(chargeRequest())).status).toBe(201);
  const response = await routes.qr(query("qr"), ORDER);
  expect(response.status).toBe(200);
  const bytes = Buffer.from(await response.arrayBuffer());
  expect(bytes.subarray(0, 8)).toEqual(PNG_MARKER);
  expect(bytes).not.toEqual(Buffer.from(damaged, "base64"));
});

test("keeps the new QR when the earlier provider response arrives last", async () => {
  const snapshots = new Map([[ORDER, order(ORDER)]]);
  const received = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let first = true;
  const transport: typeof fetch = async (request, options) => {
    const response = await fetch(request, options);
    if (first && options?.method === "POST") {
      first = false;
      received.resolve();
      await release.promise;
    }
    return response;
  };
  const routes = await setup({}, snapshots, { transport });
  const oldCharge = routes.charge(chargeRequest());
  try {
    await received.promise;
    snapshots.set(ORDER, order(ORDER, 2));
    expect((await routes.charge(chargeRequest({ ...QR_CHARGE, orderVersion: 2 }))).status).toBe(201);
  } finally {
    release.resolve();
  }
  const old = await oldCharge;
  expect((await routes.qr(query("qr"), ORDER)).status).toBe(200);
  expect(old.status).toBe(409);
});

test("does not send a QR that expires while it is being resolved", async () => {
  let material: fetchSdk.FetchQrMaterial | undefined;
  let checks = 0;
  const routes = await setup({
    clock: { now: () => new Date(nowMs + (checks++ === 0 ? 0 : 600_000)) },
    qrStore: {
      put: (_orderId, value) => {
        material = value;
      },
      get: () => material,
    },
  });
  expect((await routes.charge(chargeRequest())).status).toBe(201);
  const expired = await routes.qr(query("qr"), ORDER);
  expect(expired.status).toBe(404);
  expect(expired.headers.get("Cache-Control")).toBe("private, no-store");
});

test("covers routing and QR failures without storing or disclosing invalid data", async () => {
  await expect(setup({ storeOrigin: ORIGIN + "/page" })).rejects.toThrow("storeOrigin must be");
  await expect(setup({ logger: undefined as unknown as SafeLogger })).rejects.toThrow("logger is required");
  let stored = false;
  const routes = await setup({
    qrStore: {
      put: () => {
        stored = true;
      },
      get: () => {
        throw new Error("private QR store message");
      },
    },
  });
  gatewayMock().script("POST", "/codi/qr", [
    {
      kind: "raw-response",
      status: 201,
      body: JSON.stringify({ id: "fixture-big-payload", qrString: "A".repeat(4097) }),
    },
  ]);
  expect((await routes.charge(chargeRequest())).status).toBe(503);
  expect(stored).toBe(false);
  const failed = await routes.qr(query("qr"), ORDER);
  expect(failed.status).toBe(503);
  expect(failed.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await failed.json()).toEqual({ error: "unavailable" });
});

test("never serves a stored QR after payment", async () => {
  // Standard Webhooks validates freshness against the host clock.
  nowMs = Date.now();
  const routes = await setup();
  expect((await routes.charge(chargeRequest())).status).toBe(201);
  const [charge] = gatewayMock().creations();
  if (!charge) throw new Error("Expected a synthetic charge");
  const payment = gatewayMock().pay(charge.id);
  const notice = await gatewayMock().prepareWebhook(payment.transactionId);
  const paid = await routes.pagaqr.handlePaymentNotice({
    rawBody: new TextEncoder().encode(notice.body),
    headers: notice.headers,
  });
  expect(paid).toMatchObject({ status: 200, decision: { kind: "confirm" } });
  expect((await routes.qr(query("qr"), ORDER)).status).toBe(404);
});

test("bounds the local QR and phone session stores", async () => {
  const images = createInstanceQrStore({ now: () => new Date(nowMs) });
  for (let index = 0; index <= 256; index++) {
    await images.put(`order-${index}` as OrderId, {
      chargeId: `charge-${index}`,
      payload: "synthetic",
      expiresAtMs: nowMs + 600_000,
    });
  }
  expect(await images.get("order-0" as OrderId)).toBeUndefined();
  expect(await images.get("order-256" as OrderId)).toMatchObject({ chargeId: "charge-256" });
  const phones = createInstancePhoneCounter();
  for (let index = 0; index <= 1024; index++) {
    await phones.observe({ sessionId: `session-${index}`, phone: "5511110001", observedAtMs: nowMs });
  }
  for (const phone of ["5511110002", "5511110003", "5511110004"]) {
    expect(await phones.observe({ sessionId: "session-0", phone, observedAtMs: nowMs })).toBe(false);
  }
  expect(await phones.observe({ sessionId: "session-0", phone: "5511110005", observedAtMs: nowMs })).toBe(
    true,
  );
});

test("emits route, notice and reconciliation diagnostics through the store logger", async () => {
  nowMs = Date.now();
  const entries: SafeLogEntry[] = [];
  const logger = createSafeLogger((entry) => entries.push(entry));
  const orders = new Map(["event-a", "event-b", "event-c", "event-d"].map((id) => [id, order(id)]));
  const mock = gatewayMock();
  const phone = "5511223300";
  const traps = [mock.apiKey, mock.webhookSecret, MOCK_APPROVED_CLABE, phone];
  let failAuthorization = false;
  const routes = await setup(
    {
      logger,
      authorizeOrderAccess: () => {
        if (failAuthorization) throw new TypeError(mock.apiKey);
        return { sessionId: SESSION };
      },
    },
    orders,
    { sdkLogger: logger },
  );
  const signer = new Webhook(mock.webhookSecret);
  const send = (id: string, body: string, signed = body) => {
    const timestamp = String(Math.floor(nowMs / 1000));
    const signature = signer.sign(id, new Date(nowMs), Buffer.from(signed));
    return routes.pagaqr.handlePaymentNotice({
      rawBody: new TextEncoder().encode(body),
      headers: {
        "webhook-id": id,
        "webhook-signature": signature,
        "webhook-timestamp": timestamp,
        authorization: `Bearer ${mock.apiKey}`,
      },
    });
  };
  const digest = (id: string) => createHash("sha256").update(id).digest("hex");
  const consoleWrites = [
    vi.spyOn(console, "error").mockImplementation(() => undefined),
    vi.spyOn(console, "log").mockImplementation(() => undefined),
    vi.spyOn(console, "warn").mockImplementation(() => undefined),
    vi.spyOn(console, "info").mockImplementation(() => undefined),
  ];
  try {
    const unknown = JSON.stringify({ type: "unrecognized-fixture", diagnostics: traps });
    expect(await send("msg-oversized", unknown.padEnd(65_537, " "))).toMatchObject({ status: 413 });
    expect(await send("msg-invalid", unknown + " ", unknown)).toMatchObject({ status: 401 });
    expect(await send("msg-unknown", unknown)).toMatchObject({ status: 200 });
    const unmatched = JSON.stringify({
      type: "codi.qr.payment_received",
      transactionId: "missing-fixture-tx",
      codiQrId: "missing-fixture-qr",
      apiKeyId: mock.apiKeyId,
      bankAccountId: mock.bankAccountId,
      amount: 150,
      diagnostics: traps,
    });
    expect(await send("msg-unmatched", unmatched)).toMatchObject({ status: 200 });

    for (const [index, orderId] of Array.from(orders.keys()).entries()) {
      expect(
        (
          await routes.charge(
            chargeRequest({
              orderId,
              orderVersion: 1,
              channel: "push",
              phone: `551122330${index}`,
            }),
          )
        ).status,
      ).toBe(202);
    }
    mock.script("GET", "/transaction/bank-account/" + mock.bankAccountId, [{ kind: "respond", status: 503 }]);
    expect(await routes.pagaqr.reconcile({})).toHaveLength(4);
    failAuthorization = true;
    expect((await routes.status(query(), "event-a")).status).toBe(503);
    expect(entries.map(({ event, fields }) => ({ event, fields }))).toEqual([
      { event: "notice_too_large", fields: {} },
      { event: "notice_signature_invalid", fields: {} },
      { event: "notice_authenticated", fields: {} },
      { event: "notice_unrecognized", fields: { eventIdHash: digest("msg-unknown") } },
      { event: "notice_authenticated", fields: {} },
      { event: "notice_unmatched", fields: { eventIdHash: digest("msg-unmatched") } },
      { event: "payment_incident", fields: { reason: "unknown_attempt" } },
      { event: "multiple_phones_in_session", fields: {} },
      { event: "reconcile_listing_unavailable", fields: {} },
      { event: "sdk_error", fields: { errorName: "TypeError" } },
    ]);
    expect(JSON.stringify(entries)).not.toContain(unknown);
    expect(JSON.stringify(entries)).not.toContain(unmatched);
    for (const trap of traps) expect(JSON.stringify(entries)).not.toContain(trap);
    for (const output of consoleWrites) expect(output).not.toHaveBeenCalled();
  } finally {
    for (const output of consoleWrites) output.mockRestore();
  }
});

test("rejects an unfiltered logger before exposing Fetch routes", async () => {
  const logger = { event: () => undefined } as unknown as SafeLogger;
  await expect(setup({ logger })).rejects.toThrow(/createSafeLogger/);
});

test("preserves the HTTP safety response when the log destination fails", async () => {
  const logger = createSafeLogger(() => {
    throw new Error("private output failure");
  });
  const routes = await setup({
    logger,
    authorizeOrderAccess: () => {
      throw new TypeError("private authorization failure");
    },
  });
  const response = routes.status(query(), ORDER);
  await expect(response).resolves.toMatchObject({ status: 503 });
  expect(await (await response).json()).toEqual({ error: "unavailable" });
});

test("rejects a copied logger with an unfiltered event method", async () => {
  const filtered = createSafeLogger(() => undefined);
  const logger = { ...filtered, event: () => undefined };
  await expect(setup({ logger })).rejects.toThrow(/createSafeLogger/);
});

test("accepts an intact SDK logger when wiring routes", async () => {
  const logger = createSafeLogger(() => undefined);
  await expect(setup({ logger }, undefined, { sdkLogger: logger })).resolves.toHaveProperty(
    "charge",
    expect.any(Function),
  );
});

test("handles an async destination rejection without replacing the HTTP error", async () => {
  const destination = Promise.withResolvers<void>();
  const failure = new Error("private async output failure");
  const unhandled: Error[] = [];
  let wrote = false;
  const observe = (reason: unknown) => {
    if (reason === failure) unhandled.push(failure);
  };
  const logger = createSafeLogger(() => {
    wrote = true;
    destination.reject(failure);
    return destination.promise;
  });
  const routes = await setup({
    logger,
    authorizeOrderAccess: () => {
      throw new TypeError("private authorization failure");
    },
  });
  process.on("unhandledRejection", observe);
  try {
    await expect(routes.status(query(), ORDER)).resolves.toMatchObject({ status: 503 });
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(wrote).toBe(true);
    expect(unhandled).toEqual([]);
  } finally {
    process.off("unhandledRejection", observe);
    destination.resolve();
    await Promise.allSettled([destination.promise]);
  }
});

test("preserves the HTTP error if reading an error name throws", async () => {
  const entries: SafeLogEntry[] = [];
  const logger = createSafeLogger((entry) => entries.push(entry));
  const error = Object.defineProperty(new Error("private cause"), "name", {
    get() {
      throw new Error("private getter failure");
    },
  });
  const routes = await setup({
    logger,
    authorizeOrderAccess: () => {
      throw error;
    },
  });
  await expect(routes.status(query(), ORDER)).resolves.toMatchObject({ status: 503 });
  expect(entries.map(({ event, fields }) => ({ event, fields }))).toEqual([
    { event: "sdk_error", fields: { errorName: "Error" } },
  ]);
});

// Acceptance: the contract the buyer checkout consumes.
test("follows the buyer through the checkout contract", async () => {
  const routes = await setup({}, new Map([[ORDER, order(ORDER, 3)]]));
  expect(await (await routes.status(query(), ORDER)).json()).toEqual({ state: "pending" });
  const stale = await routes.charge(chargeRequest({ ...QR_CHARGE, orderVersion: 2 }));
  expect(stale.status).toBe(409);
  expect(await stale.json()).toEqual({ error: "order_changed" });
  expect(operationRequests()).toEqual([]);
  const charged = await routes.charge(chargeRequest({ ...QR_CHARGE, orderVersion: 3 }));
  expect(charged.status).toBe(201);
  expect(await charged.json()).toEqual({ kind: "qr", expiresAt: new Date(nowMs + 600_000).toISOString() });
  expect(await (await routes.status(query(), ORDER)).json()).toEqual({
    state: "charge_issued",
    channel: "qr",
  });
});
describe("the payment status the buyer checkout reads", () => {
  test("reports a chargeable order without an attempt as pending", async () => {
    const routes = await setup();
    const status = await routes.status(query(), ORDER);
    expect(status.status).toBe(200);
    expect(await status.json()).toEqual({ state: "pending" });
  });

  test("reports a cancelled order without an attempt as cancelled", async () => {
    const routes = await setup({}, new Map([[ORDER, { ...order(ORDER), cancelled: true }]]));
    expect(await (await routes.status(query(), ORDER)).json()).toEqual({ state: "cancelled" });
  });

  test("tells the channel of a reserved attempt still waiting for the gateway", async () => {
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const routes = await setup({}, undefined, {
      transport: async (input, init) => {
        if (init?.method === "POST") await held;
        return fetch(input, init);
      },
    });
    const charging = routes.charge(chargeRequest());
    let reserved: unknown;
    for (let tries = 0; tries < 200; tries++) {
      reserved = await (await routes.status(query(), ORDER)).json();
      if ((reserved as { channel?: string }).channel) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(reserved).toEqual({ state: "pending", channel: "qr" });
    release?.();
    expect((await charging).status).toBe(201);
  });

  test("tells the channel of an issued push and of an uncertain charge", async () => {
    let pushes = 0;
    const routes = await setup({}, new Map([ORDER, OTHER].map((id) => [id, order(id)])), {
      // The second push loses its answer: the gateway may or may not have created it.
      transport: (input, init) =>
        init?.method === "POST" && ++pushes === 2
          ? Promise.reject(new TypeError("network down"))
          : fetch(input, init),
    });
    const push = { orderId: ORDER, orderVersion: 1, channel: "push", phone: "5511111111" };
    expect((await routes.charge(chargeRequest(push))).status).toBe(202);
    expect(await (await routes.status(query(), ORDER)).json()).toEqual({
      state: "charge_issued",
      channel: "push",
    });
    const uncertain = { orderId: OTHER, orderVersion: 1, channel: "push", phone: "5522222222" };
    expect((await routes.charge(chargeRequest(uncertain))).status).toBe(202);
    expect(await (await routes.status(query(), OTHER)).json()).toEqual({
      state: "charge_uncertain",
      channel: "push",
    });
  });

  test("leaves the channel out once the attempt is over", async () => {
    const routes = await setup({}, undefined, {
      transport: (input, init) =>
        init?.method === "POST" ? Promise.resolve(new Response("{}", { status: 400 })) : fetch(input, init),
    });
    expect((await routes.charge(chargeRequest())).status).toBe(502);
    expect(await (await routes.status(query(), ORDER)).json()).toEqual({ state: "expired" });
  });

  test("reports a paid order without a channel", async () => {
    nowMs = Date.now();
    const routes = await setup();
    expect((await routes.charge(chargeRequest())).status).toBe(201);
    const [charge] = gatewayMock().creations();
    if (!charge) throw new Error("Expected a synthetic charge");
    const notice = await gatewayMock().prepareWebhook(gatewayMock().pay(charge.id).transactionId);
    await routes.pagaqr.handlePaymentNotice({
      rawBody: new TextEncoder().encode(notice.body),
      headers: notice.headers,
    });
    expect(await (await routes.status(query(), ORDER)).json()).toEqual({ state: "paid" });
  });

  test("offers the current version again after the order changed", async () => {
    const snapshots = new Map([[ORDER, order(ORDER, 1)]]);
    const routes = await setup({}, snapshots);
    expect((await routes.charge(chargeRequest())).status).toBe(201);
    snapshots.set(ORDER, order(ORDER, 2));
    expect(await (await routes.status(query(), ORDER)).json()).toEqual({ state: "pending" });
  });

  test("reads the status without reaching the gateway", async () => {
    const routes = await setup();
    expect((await routes.charge(chargeRequest())).status).toBe(201);
    const before = operationRequests();
    for (const id of [ORDER, OTHER, "missing"]) await routes.status(query(), id);
    expect(operationRequests()).toEqual(before);
  });
});

describe("the order version the buyer saw", () => {
  test("refuses a charge for a version the buyer did not see before the gateway", async () => {
    const routes = await setup({}, new Map([[ORDER, order(ORDER, 3)]]));
    const stale = await routes.charge(chargeRequest({ ...QR_CHARGE, orderVersion: 2 }));
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ error: "order_changed" });
    expect(operationRequests()).toEqual([]);
    expect(await (await routes.status(query(), ORDER)).json()).toEqual({ state: "pending" });
  });

  test("requires a positive safe integer version", async () => {
    const routes = await setup({}, new Map([[ORDER, order(ORDER, 3)]]));
    const withoutVersion = { orderId: ORDER, channel: "qr" };
    for (const body of [
      withoutVersion,
      ...[0, -1, 1.5, "3", Number.MAX_SAFE_INTEGER + 1, null].map((orderVersion) => ({
        ...QR_CHARGE,
        orderVersion,
      })),
    ]) {
      expect((await routes.charge(chargeRequest(body))).status, JSON.stringify(body)).toBe(400);
    }
    expect(operationRequests()).toEqual([]);
    // The highest version the body accepts reaches the version check, not the shape check.
    const highest = await routes.charge(
      chargeRequest({ ...QR_CHARGE, orderVersion: Number.MAX_SAFE_INTEGER }),
    );
    expect(await highest.json()).toEqual({ error: "order_changed" });
    expect((await routes.charge(chargeRequest({ ...QR_CHARGE, orderVersion: 3 }))).status).toBe(201);
  });

  test("checks the version against the snapshot it reserves", async () => {
    let reads = 0;
    const drifting = new Map([[ORDER, order(ORDER, 3)]]);
    const original = drifting.get.bind(drifting);
    drifting.get = (id: string) => {
      reads++;
      // A later read would already see the next version.
      return reads === 1 ? original(id) : order(ORDER, 4);
    };
    const routes = await setup({}, drifting);
    reads = 0;
    // A push charge reads the snapshot once in the use case and never again in the route.
    const charged = await routes.charge(
      chargeRequest({ orderId: ORDER, orderVersion: 3, channel: "push", phone: "5511111111" }),
    );
    expect(charged.status).toBe(202);
  });
});

test("never serves the QR of an older version of the order", async () => {
  if (!db) throw new Error("The database fixture was not opened");
  // Both instances read the same stored QR, so the second one's 404 comes from the version and not a missing image.
  const shared = createPostgresQrStore(db.pool, { now: () => new Date(nowMs) });
  const snapshots = new Map([[ORDER, order(ORDER, 1)]]);
  const routes = await setup({ qrStore: shared }, snapshots);
  const other = await setup({ qrStore: shared }, snapshots);
  expect((await routes.charge(chargeRequest())).status).toBe(201);
  expect((await routes.qr(query("qr"), ORDER)).status).toBe(200);
  expect((await other.qr(query("qr"), ORDER)).status).toBe(200);
  snapshots.set(ORDER, order(ORDER, 2));
  expect((await routes.qr(query("qr"), ORDER)).status).toBe(404);
  expect((await other.qr(query("qr"), ORDER)).status).toBe(404);
  snapshots.set(ORDER, { ...order(ORDER, 1), cancelled: true });
  expect((await routes.qr(query("qr"), ORDER)).status).toBe(404);
});

test("keeps the current QR when an old writer finishes last", async () => {
  if (!db) throw new Error("The database fixture was not opened");
  const shared = createPostgresQrStore(db.pool, { now: () => new Date(nowMs) });
  const held = Promise.withResolvers<void>();
  const reached = Promise.withResolvers<void>();
  let first = true;
  // The first writer stops right before its write, as a slow instance would.
  const slow: typeof shared = {
    get: (id) => shared.get(id),
    put: async (id, material) => {
      if (first) {
        first = false;
        reached.resolve();
        await held.promise;
      }
      await shared.put(id, material);
    },
  };
  const snapshots = new Map([[ORDER, order(ORDER, 1)]]);
  const old = await setup({ qrStore: slow }, snapshots);
  const current = await setup({ qrStore: shared }, snapshots);
  const oldCharge = old.charge(chargeRequest());
  await reached.promise;
  snapshots.set(ORDER, order(ORDER, 2));
  expect((await current.charge(chargeRequest({ ...QR_CHARGE, orderVersion: 2 }))).status).toBe(201);
  held.resolve();
  await oldCharge;
  expect(await (await current.status(query(), ORDER)).json()).toEqual({
    state: "charge_issued",
    channel: "qr",
  });
  expect((await current.qr(query("qr"), ORDER)).status).toBe(200);
  expect((await old.qr(query("qr"), ORDER)).status).toBe(200);
});

test("keeps the current QR when an old writer is already inside its SQL", async () => {
  if (!db) throw new Error("The database fixture was not opened");
  const pool = db.pool;
  const shared = createPostgresQrStore(pool, { now: () => new Date(nowMs) });
  // The first QR write stops inside its own statement, after its snapshot is taken, until the test lets it go.
  // A sequence, not a table: its value is visible to every session at once, committed or not.
  await pool.query("CREATE SEQUENCE qr_hold_seq");
  await pool.query(`CREATE FUNCTION qr_hold() RETURNS trigger AS $$
    BEGIN
      IF nextval('qr_hold_seq') = 1 THEN
        PERFORM pg_advisory_lock(991199);
        PERFORM pg_advisory_unlock(991199);
      END IF;
      RETURN NEW;
    END $$ LANGUAGE plpgsql`);
  await pool.query(
    "CREATE TRIGGER qr_hold BEFORE INSERT ON pagaqr_qr_material FOR EACH ROW EXECUTE FUNCTION qr_hold()",
  );
  const gate = await pool.connect();
  try {
    await gate.query("SELECT pg_advisory_lock(991199)");
    const snapshots = new Map([[ORDER, order(ORDER, 1)]]);
    const old = await setup({ qrStore: shared }, snapshots);
    const current = await setup({ qrStore: shared }, snapshots);
    const oldCharge = old.charge(chargeRequest());
    // The old writer is inside its SQL when it waits on the test lock.
    for (let tries = 0; ; tries++) {
      const { rows } = await pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM pg_locks
         WHERE locktype = 'advisory' AND NOT granted AND objid = 991199 AND objsubid = 1
           AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
      );
      if ((rows[0]?.n ?? 0) > 0) break;
      if (tries > 250) throw new Error("the old writer never reached its SQL");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    snapshots.set(ORDER, order(ORDER, 2));
    const currentCharge = current.charge(chargeRequest({ ...QR_CHARGE, orderVersion: 2 }));
    // Without the order lock in the write the current charge finishes before the old writer resumes; with it, the
    // current charge waits on the order's lock. Either way the old writer is released only then.
    let settled = false;
    void currentCharge.then(() => (settled = true));
    for (let tries = 0; !settled; tries++) {
      const { rows } = await pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM pg_locks
         WHERE locktype = 'advisory' AND NOT granted AND objsubid = 2 AND classid = 4718202
           AND objid = hashtext($1)::oid
           AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
        [ORDER],
      );
      if ((rows[0]?.n ?? 0) > 0) break;
      if (tries > 250) throw new Error("the current charge neither finished nor waited");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await gate.query("SELECT pg_advisory_unlock(991199)");
    await oldCharge;
    expect((await currentCharge).status).toBe(201);
    const [latest] = gatewayMock().creations().slice(-1);
    const { rows } = await pool.query<{ charge_id: string }>(
      "SELECT charge_id FROM pagaqr_qr_material WHERE order_id = $1",
      [ORDER],
    );
    expect(rows[0]?.charge_id).toBe(latest?.id);
    expect((await old.qr(query("qr"), ORDER)).status).toBe(200);
  } finally {
    await gate.query("SELECT pg_advisory_unlock_all()").catch(() => undefined);
    gate.release();
  }
});

test("reports a charge past its expiry as expired, and lets the buyer charge again", async () => {
  const routes = await setup();
  expect((await routes.charge(chargeRequest())).status).toBe(201);
  // The expiry passes with nothing paid: no reconciliation has run yet.
  nowMs += 600_000;
  expect(await (await routes.status(query(), ORDER)).json()).toEqual({ state: "expired" });
  expect((await routes.qr(query("qr"), ORDER)).status).toBe(404);
  // Expired is chargeable: a new charge is issued for the same version.
  expect((await routes.charge(chargeRequest())).status).toBe(201);
  expect(await (await routes.status(query(), ORDER)).json()).toEqual({
    state: "charge_issued",
    channel: "qr",
  });
});

test("reports the actual push limit and an opaque access denial", async () => {
  const pending = new Map(["first", "second", "third", "fourth"].map((id) => [id, order(id)]));
  let allowed = true;
  const routes = await setup(
    {
      authorizeOrderAccess: () => (allowed ? { sessionId: SESSION } : false),
    },
    pending,
  );
  for (const id of pending.keys()) {
    const response = await routes.charge(
      chargeRequest({ orderId: id, orderVersion: 1, channel: "push", phone: "5511223399" }),
    );
    expect(response.status).toBe(id === "fourth" ? 429 : 202);
  }
  allowed = false;
  expect((await routes.status(query(), "first")).status).toBe(404);
  expect(events).toEqual([
    { name: "push_limit", fields: {} },
    { name: "order_access_denied", fields: {} },
  ]);
});

test("sets nosniff on successful and hidden orders", async () => {
  const routes = await setup();
  const known = await routes.status(query(), ORDER);
  const absent = await routes.status(query(), "missing-order");
  expect([known.status, absent.status]).toEqual([200, 404]);
  for (const response of [known, absent]) {
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  }
});
