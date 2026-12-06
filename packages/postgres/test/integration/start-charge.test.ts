import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import { centavosSinValidar, createSafeLogger, type OrderId, type OrderSnapshot } from "pagaqr";
import { createPagaqr, type CreatePagaqrDeps } from "pagaqr/app";
import { createNoticeVerifier } from "pagaqr/fetch";
import { createPeyGateway } from "pagaqr/pey";
import { afterEach, beforeEach, expect, test } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresPersistence, migrate } from "../../src/index.js";
import { fixtureStartup, MOCK_APPROVED_CLABE } from "./support/startup.js";

// Starting a charge: the amount comes from the store's own snapshot, the attempt is reserved in
// the database before the gateway is called, and a second charge never goes out while the first
// is unresolved.

const PHONE = "5511110000";
const SECRET = "a-store-secret-that-is-long-enough-1234";

let db: IsolatedDatabase;
let mock: PeyMock;
beforeEach(async () => {
  db = await isolatedDatabase();
  await migrate(db.pool);
  mock = await startPeyMock();
});
afterEach(async () => {
  await mock.close();
  await db.dispose();
});

const silent = createSafeLogger(() => undefined);
const order = (id: string, overrides: Partial<OrderSnapshot> = {}): OrderSnapshot => ({
  orderId: id as OrderId,
  version: 1,
  total: centavosSinValidar(15000),
  cancelled: false,
  ...overrides,
});

function deps(
  orders: readonly OrderSnapshot[],
  overrides: Partial<CreatePagaqrDeps> = {},
  timeoutMs?: number,
): CreatePagaqrDeps {
  return {
    startup: fixtureStartup(mock),
    config: {
      environment: "test",
      gatewayBaseUrl: mock.baseUrl,
      webhookSecrets: [mock.webhookSecret],
      bankAccountId: mock.bankAccountId,
      approvedClabe: MOCK_APPROVED_CLABE,
      pushExpirationSeconds: 600,
      qrExpirationSeconds: 600,
    },
    verifyNotice: createNoticeVerifier([mock.webhookSecret]),
    gateway: createPeyGateway({
      baseUrl: mock.baseUrl,
      apiKey: mock.apiKey,
      bankAccountId: mock.bankAccountId,
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
    }),
    persistence: createPostgresPersistence(db.pool),
    orders: {
      getOrderSnapshot: (id) => Promise.resolve(orders.find((o) => o.orderId === id)),
    },
    store: { bankAccountId: mock.bankAccountId, apiKeyId: mock.apiKeyId },
    clock: { now: () => new Date() },
    logger: silent,
    phoneKeySecret: SECRET,
    ...overrides,
  };
}

const posts = () => mock.requests().filter((r) => r.method === "POST").length;

test("charges the server snapshot amount", async () => {
  const pagaqr = await createPagaqr(deps([order("ord-a", { total: centavosSinValidar(15037) })]));
  // A caller that slips an amount in by any route is ignored: the snapshot decides.
  const input = { orderId: "ord-a" as OrderId, channel: "qr" as const, amount: centavosSinValidar(100) };
  const result = await pagaqr.startCharge(input);
  expect(result).toMatchObject({ kind: "qr" });
  expect(mock.requests().at(-1)).toMatchObject({ method: "POST", path: "/codi/qr", amountLiteral: "150.37" });
});

test("refuses an order it cannot charge without calling the gateway", async () => {
  const pagaqr = await createPagaqr(
    deps([
      order("ord-cancelled", { cancelled: true }),
      order("ord-zero", { total: centavosSinValidar(0) }),
      order("ord-unsafe", { total: centavosSinValidar(Number.MAX_SAFE_INTEGER + 1) }),
    ]),
  );
  const start = (id: string) => pagaqr.startCharge({ orderId: id as OrderId, channel: "qr" });
  expect(await start("ord-missing")).toEqual({ kind: "rejected", reason: "order_not_found" });
  expect(await start("ord-cancelled")).toEqual({ kind: "rejected", reason: "order_cancelled" });
  expect(await start("ord-zero")).toEqual({ kind: "rejected", reason: "invalid_total" });
  await expect(start("ord-unsafe")).resolves.toEqual({ kind: "rejected", reason: "invalid_total" });
  expect(posts()).toBe(0);
});

test("two simultaneous starts of one order send a single charge", async () => {
  const pagaqr = await createPagaqr(deps([order("ord-b")]));
  const start = () => pagaqr.startCharge({ orderId: "ord-b" as OrderId, channel: "qr" });
  const results = await Promise.all([start(), start()]);
  expect(results.map((r) => r.kind).sort()).toEqual(["qr", "rejected"]);
  expect(results).toContainEqual({ kind: "rejected", reason: "active_attempt" });
  expect(posts()).toBe(1);
});

test("an uncertain creation blocks a new charge until it expires", async () => {
  const pagaqr = await createPagaqr(deps([order("ord-c")], {}, 200));
  mock.script("POST", "/codi/qr", [{ kind: "hold-after-create" }]);
  const first = await pagaqr.startCharge({ orderId: "ord-c" as OrderId, channel: "qr" });
  expect(first).toMatchObject({ kind: "uncertain" });
  const again = await pagaqr.startCharge({ orderId: "ord-c" as OrderId, channel: "qr" });
  expect(again).toEqual({ kind: "rejected", reason: "active_attempt" });
  expect(posts()).toBe(1);
});

test("preserves an uncertain attempt for a malformed gateway success", async () => {
  const snapshot = order("ord-malformed-success");
  const { orderId } = snapshot;
  const sdk = await createPagaqr(deps([snapshot]));
  mock.script("POST", "/codi/qr", [{ kind: "respond", status: 201, body: null }]);
  const start = () => sdk.startCharge({ orderId, channel: "qr" });
  const pending = start();
  await expect(pending).resolves.toMatchObject({ kind: "uncertain" });
  const result = await pending;
  expect("expiresAt" in result && result.expiresAt).toBeInstanceOf(Date);
  expect((await sdk.getOrderTimeline(orderId)).map(({ kind }) => kind)).toEqual([
    "attempt_reserved",
    "charge_uncertain",
  ]);
  await expect(start()).resolves.toEqual({ kind: "rejected", reason: "active_attempt" });
  expect(posts()).toBe(1);
});

test("preserves the uncertain attempt even when the gateway throws", async () => {
  const snapshot = order("ord-gateway-exception");
  const arranged = deps([snapshot]);
  const sdk = await createPagaqr({
    ...arranged,
    gateway: {
      ...arranged.gateway,
      createQrCharge: () => Promise.reject(new Error("synthetic transport error")),
    },
  });
  const { orderId } = snapshot;
  const start = () => sdk.startCharge({ orderId, channel: "qr" });
  await expect(start()).resolves.toMatchObject({ kind: "uncertain" });
  expect((await sdk.getOrderTimeline(orderId)).map(({ kind }) => kind)).toEqual([
    "attempt_reserved",
    "charge_uncertain",
  ]);
  await expect(start()).resolves.toEqual({ kind: "rejected", reason: "active_attempt" });
});

test("a definite rejection from the gateway frees the order", async () => {
  const pagaqr = await createPagaqr(deps([order("ord-d")]));
  mock.script("POST", "/codi/qr", [{ kind: "respond", status: 400 }]);
  const start = () => pagaqr.startCharge({ orderId: "ord-d" as OrderId, channel: "qr" });
  expect(await start()).toEqual({ kind: "rejected", reason: "gateway_rejected" });
  expect(await start()).toMatchObject({ kind: "qr" });
  expect(posts()).toBe(2);
});

test("limits pushes to a phone and charges per store, and honours the switch", async () => {
  const orders = ["ord-p1", "ord-p2", "ord-p3", "ord-p4", "ord-s1", "ord-s2", "ord-s3"].map((id) =>
    order(id),
  );
  const pushes = await createPagaqr(deps(orders, { limits: { store: { max: 100, windowMs: 3_600_000 } } }));
  for (const id of ["ord-p1", "ord-p2", "ord-p3"]) {
    expect(await pushes.startCharge({ orderId: id as OrderId, channel: "push", phone: PHONE })).toMatchObject(
      {
        kind: "push_sent",
      },
    );
  }
  expect(await pushes.startCharge({ orderId: "ord-p4" as OrderId, channel: "push", phone: PHONE })).toEqual({
    kind: "rejected",
    reason: "push_limit",
  });

  // The window is the store's, not the instance's: the three pushes above already count.
  const store = await createPagaqr(deps(orders, { limits: { store: { max: 4, windowMs: 3_600_000 } } }));
  await store.startCharge({ orderId: "ord-s1" as OrderId, channel: "qr" });
  expect(await store.startCharge({ orderId: "ord-s2" as OrderId, channel: "qr" })).toEqual({
    kind: "rejected",
    reason: "store_limit",
  });

  const off = await createPagaqr(deps(orders, { limits: { chargesEnabled: false } }));
  const before = posts();
  expect(await off.startCharge({ orderId: "ord-s3" as OrderId, channel: "qr" })).toEqual({
    kind: "rejected",
    reason: "charges_disabled",
  });
  expect(posts()).toBe(before);
});

test("never stores the phone, only its keyed hash", async () => {
  const pagaqr = await createPagaqr(deps([order("ord-h")]));
  await pagaqr.startCharge({ orderId: "ord-h" as OrderId, channel: "push", phone: PHONE });
  const stored = await db.pool.query<{ phone_key: string }>("SELECT phone_key FROM pagaqr_attempts");
  const key = stored.rows[0]?.phone_key ?? "";
  expect(key).toMatch(/^[0-9a-f]{64}$/);
  expect(key).not.toContain(PHONE);
  const dump = await db.pool.query<{ row: string }>(
    "SELECT row_to_json(a)::text AS row FROM pagaqr_attempts a",
  );
  expect(dump.rows.map((r) => r.row).join("")).not.toContain(PHONE);
});

test("refuses a push without a phone", async () => {
  const pagaqr = await createPagaqr(deps([order("ord-n")]));
  await expect(pagaqr.startCharge({ orderId: "ord-n" as OrderId, channel: "push" })).rejects.toThrow(/phone/);
  expect(posts()).toBe(0);
});

test("a new createPagaqr over the same database keeps an uncertain attempt blocking", async () => {
  let now = Date.now();
  const clock = { now: () => new Date(now) };
  const first = await createPagaqr(deps([order("ord-r")], { clock }, 200));
  mock.script("POST", "/codi/qr", [{ kind: "hold-after-create" }]);
  expect(await first.startCharge({ orderId: "ord-r" as OrderId, channel: "qr" })).toMatchObject({
    kind: "uncertain",
  });

  const second = await createPagaqr(deps([order("ord-r")], { clock }));
  expect(await second.startCharge({ orderId: "ord-r" as OrderId, channel: "qr" })).toEqual({
    kind: "rejected",
    reason: "active_attempt",
  });
  expect(posts()).toBe(1);

  now += 11 * 60_000;
  expect(await second.startCharge({ orderId: "ord-r" as OrderId, channel: "qr" })).toMatchObject({
    kind: "qr",
  });
  expect(posts()).toBe(2);
});
