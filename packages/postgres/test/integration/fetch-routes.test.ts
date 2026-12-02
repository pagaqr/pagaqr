import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import { centavosSinValidar, type LoggerPort, type OrderId, type OrderSnapshot } from "pagaqr";
import { createPagaqr } from "pagaqr/app";
import * as fetchSdk from "pagaqr/fetch";
import { createPeyGateway } from "pagaqr/pey";
import { afterEach, beforeEach, expect, test } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { createInstanceQrStore } from "../../../pagaqr/src/adapters/fetch/qr-store.js";
import { createInstancePhoneCounter } from "../../../pagaqr/src/adapters/fetch/session-phones.js";
import { createPostgresPersistence, migrate } from "../../src/index.js";

const ORIGIN = "https://shop.example.test";
const ORDER = "order-1";
const OTHER = "order-2";
const QR_CHARGE = { orderId: ORDER, channel: "qr" } as const;
const SESSION = "synthetic-session";
let db: IsolatedDatabase | undefined;
let mock: PeyMock | undefined;
let nowMs: number;
let events: { name: string; fields: Readonly<Record<string, string | number | boolean>> }[];

beforeEach(async () => {
  nowMs = Date.parse("2026-12-02T12:00:00Z");
  events = [];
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

function order(id: string, version = 1): OrderSnapshot {
  return { orderId: id as OrderId, version, total: centavosSinValidar(15000), cancelled: false };
}

function setup(
  overrides: Partial<fetchSdk.FetchRoutesOptions> = {},
  snapshots = new Map([ORDER, OTHER].map((id) => [id, order(id)])),
  settings: { chargesEnabled?: boolean; transport?: typeof fetch } = {},
) {
  expect(typeof fetchSdk.createFetchRoutes).toBe("function");
  const pey = gatewayMock();
  if (!db) throw new Error("The database fixture was not opened");
  const logger: LoggerPort = { event: (name, fields) => events.push({ name, fields }) };
  const clock = { now: () => new Date(nowMs) };
  const pagaqr = createPagaqr({
    config: {
      environment: "test",
      gatewayBaseUrl: pey.baseUrl,
      webhookSecrets: [pey.webhookSecret],
      bankAccountId: pey.bankAccountId,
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
  const response = await setup().charge(chargeRequest(QR_CHARGE, null));
  expect(response.status).toBe(403);
  expect(gatewayMock().requests()).toEqual([]);
});

test("accepts only POST from the exact store origin", async () => {
  const routes = setup();
  const wrongMethod = await routes.charge(chargeRequest(QR_CHARGE, ORIGIN, "GET"));
  expect(wrongMethod.status).toBe(405);
  expect(wrongMethod.headers.get("Allow")).toBe("POST");
  for (const origin of ["https://another.example.test", ORIGIN + ".evil.example.test", "null"]) {
    expect((await routes.charge(chargeRequest(QR_CHARGE, origin))).status).toBe(403);
  }
  expect(gatewayMock().requests()).toEqual([]);
  const accepted = await routes.charge(chargeRequest());
  expect(accepted.status).toBe(201);
  expect(await accepted.json()).toMatchObject({ kind: "qr" });
  expect(gatewayMock().requests()).toEqual([{ method: "POST", path: "/codi/qr", amountLiteral: "150.00" }]);
});

test("rejects the amount and unknown fields before the gateway", async () => {
  const routes = setup();
  for (const body of [
    { ...QR_CHARGE, amount: 100 },
    { ...QR_CHARGE, arbitrary: true },
    { ...QR_CHARGE, phone: "5511111111" },
    { orderId: ORDER, channel: "push", phone: "5511111111", amount: 100 },
    { orderId: ORDER, channel: "push", phone: "123" },
    { orderId: ORDER, channel: "push" },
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
  expect(gatewayMock().requests()).toEqual([]);
});

function query(kind: "status" | "qr" = "status", method = "GET") {
  return new Request(ORIGIN + "/api/pagaqr/" + kind, { method });
}

test("keeps unauthorized orders indistinguishable from missing orders", async () => {
  let otherAuthorized = false;
  const routes = setup({
    authorizeOrderAccess: (_request, orderId) =>
      orderId !== OTHER || otherAuthorized ? { sessionId: SESSION } : false,
  });
  const deniedCharge = await routes.charge(chargeRequest({ ...QR_CHARGE, orderId: OTHER }));
  const missingCharge = await routes.charge(chargeRequest({ ...QR_CHARGE, orderId: "missing" }));
  expect(deniedCharge.status).toBe(404);
  expect(missingCharge.status).toBe(404);
  expect(await deniedCharge.text()).toBe(await missingCharge.text());
  expect(gatewayMock().requests()).toEqual([]);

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
  const reads = gatewayMock().requests();
  expect(await (await routes.status(query(), ORDER)).json()).toEqual({ state: "charge_issued" });
  const post = await routes.status(query("status", "POST"), ORDER);
  expect(post.status).toBe(405);
  expect(post.headers.get("Allow")).toBe("GET");
  expect(gatewayMock().requests()).toEqual(reads);
});

test("requires the store authorization callback when building the routes", () => {
  expect(() =>
    setup({ authorizeOrderAccess: undefined as unknown as fetchSdk.AuthorizeOrderAccess }),
  ).toThrow("authorizeOrderAccess is required");
});

test("marks successful and unsuccessful responses private and uncached", async () => {
  const routes = setup();
  const withoutAccess = setup({ authorizeOrderAccess: () => false });
  const broken = setup({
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
  const routes = setup();
  const charge = await routes.charge(chargeRequest());
  expect(charge.status).toBe(201);
  const result: unknown = await charge.json();
  expect(result).not.toHaveProperty("qrPayload");
  expect(result).not.toHaveProperty("qrImage");
  expect(result).not.toHaveProperty("chargeId");

  expect(typeof routes.qr).toBe("function");
  const requests = gatewayMock().requests();
  const image = await routes.qr(query("qr"), ORDER);
  expect(image.status).toBe(200);
  expect(image.headers.get("Content-Type")).toBe("image/png");
  expect(image.headers.get("Cache-Control")).toBe("private, no-store");
  expect(image.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(Buffer.from(await image.arrayBuffer())).toEqual(Buffer.from(VENDOR_PNG, "base64"));
  expect(gatewayMock().requests()).toEqual(requests);
});

test("draws distinct PNGs from distinct gateway payloads", async () => {
  const routes = setup();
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
  const previous = setup({}, snapshots);
  const fresh = setup({}, snapshots);
  expect((await previous.charge(chargeRequest())).status).toBe(201);
  expect((await previous.qr(query("qr"), ORDER)).status).toBe(200);
  snapshots.set(ORDER, order(ORDER, 2));
  nowMs += advanceMs;
  expect((await fresh.charge(chargeRequest())).status).toBe(201);
  expect((await previous.qr(query("qr"), ORDER)).status).toBe(404);
  expect((await fresh.qr(query("qr"), ORDER)).status).toBe(200);
}

test("never serves a QR from a superseded attempt", async () => {
  await replaceQr(1);
});

test("matches the replacement QR even when attempts share a creation timestamp", async () => {
  await replaceQr(0);
});

test("uses the same QR response for unauthorized, absent and expired images", async () => {
  let allowed = true;
  const routes = setup({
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
  const routes = setup(
    {
      authorizeOrderAccess: (_request, orderId) => ({
        sessionId: orderId.startsWith("b") ? "session-b" : "session-a",
      }),
    },
    snapshots,
  );
  async function push(id: string, number: number) {
    const phone = "55111110" + String(number).padStart(2, "0");
    const request = chargeRequest({ orderId: id, channel: "push", phone });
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
  const routes = setup({
    authorizeOrderAccess: () => ({ sessionId: "verified-session" }),
    phoneSessions: {
      observe: (input) => {
        observed.push(input);
        return true;
      },
    },
  });
  const request = chargeRequest({ orderId: ORDER, channel: "push", phone: "5511111111" });
  request.headers.set("x-session-id", "caller-supplied");
  expect((await routes.charge(request)).status).toBe(202);
  expect(observed).toEqual([{ sessionId: "verified-session", phone: "5511111111", observedAtMs: nowMs }]);
  expect(events).toEqual([{ name: "multiple_phones_in_session", fields: {} }]);
});

test("rejects a large cloned body while its other branch stays open", async () => {
  const routes = setup();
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
    expect(gatewayMock().requests()).toEqual([]);
  } finally {
    clearTimeout(timer);
    control?.close();
    await retained.arrayBuffer();
    await charge;
  }
});

test("accepts a valid charge body at the byte limit", async () => {
  const routes = setup();
  const request = new Request(ORIGIN + "/api/pagaqr/charge", {
    method: "POST",
    headers: { Origin: ORIGIN },
    body: JSON.stringify(QR_CHARGE).padEnd(4096, " "),
  });
  expect((await routes.charge(request)).status).toBe(201);
});

test("conceals a missing order when the store is paused", async () => {
  const routes = setup(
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
  expect(gatewayMock().requests()).toEqual([]);
});

test("does not charge an existing order while paused", async () => {
  const routes = setup({}, undefined, { chargesEnabled: false });
  const response = await routes.charge(chargeRequest());
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "charges_disabled" });
  expect(gatewayMock().requests()).toEqual([]);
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
  const routes = setup();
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
    if (first) {
      first = false;
      received.resolve();
      await release.promise;
    }
    return response;
  };
  const routes = setup({}, snapshots, { transport });
  const oldCharge = routes.charge(chargeRequest());
  try {
    await received.promise;
    snapshots.set(ORDER, order(ORDER, 2));
    expect((await routes.charge(chargeRequest())).status).toBe(201);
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
  const routes = setup({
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
  expect(() => setup({ storeOrigin: ORIGIN + "/page" })).toThrow("storeOrigin must be");
  expect(() => setup({ logger: undefined as unknown as LoggerPort })).toThrow("logger is required");
  let stored = false;
  const routes = setup({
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
  const routes = setup();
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
