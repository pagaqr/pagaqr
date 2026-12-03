import { readFileSync } from "node:fs";
import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import type { OrderId } from "pagaqr";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { MOCK_APPROVED_CLABE } from "../../../../packages/postgres/test/integration/support/startup.js";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { createOrderAccess } from "../../src/pagaqr/access";
import { startPayments, type Payments } from "../../src/pagaqr/compose";
import { createCronHandler } from "../../src/pagaqr/cron";
import { catalog } from "../../src/store/catalog";
import { createOrderService } from "../../src/store/order-service";
import { createOrderSnapshotPort } from "../../src/store/order-snapshot";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";

const ORIGIN = "http://localhost:3000";
const SECRET = "synthetic-cron-secret-0123456789abcdef";
let db: IsolatedDatabase;
let pey: PeyMock;
let payments: Payments | undefined;
let nowMs: number;

beforeEach(async () => {
  nowMs = Date.now();
  db = await isolatedDatabase();
  pey = await startPeyMock({ clock: () => nowMs });
});

afterEach(async () => {
  await payments?.pool.end();
  payments = undefined;
  await pey.close();
  await db.dispose();
});

/** A paid order whose notice never arrived: only the reconciliation can find the payment. */
async function paidWithoutNotice() {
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
      cronSecret: SECRET,
    },
    {
      orders: createOrderSnapshotPort(repository),
      authorizeOrderAccess: createOrderAccess((id) => service.ownerOf(id)),
      migrateStore,
      clock: { now: () => new Date(nowMs) },
    },
  );
  const created = await service.create([{ productId: "taza-barro", quantity: 1 }]);
  if (!created.ok) throw new Error("expected an order");
  const order = created.value;
  expect(await payments.sdk.startCharge({ orderId: order.id, channel: "qr" })).toMatchObject({ kind: "qr" });
  const [charge] = pey.creations();
  if (!charge) throw new Error("expected a charge");
  pey.pay(charge.id);
  const composed = payments;
  const cron = (fulfill: (id: OrderId) => Promise<boolean> = (id) => repository.markFulfilled(id)) =>
    createCronHandler({ loader: { get: () => Promise.resolve(composed) }, secret: () => SECRET, fulfill });
  const run = (handler = cron(), authorization = `Bearer ${SECRET}`) =>
    handler(new Request(ORIGIN + "/api/pagaqr/cron", { headers: { authorization } }));
  const deliveries = async () =>
    (
      await db.pool.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM store_orders WHERE order_id = $1 AND fulfilled_at IS NOT NULL",
        [order.id],
      )
    ).rows[0]?.n;
  return { order, repository, cron, run, deliveries, payments: composed };
}

// Acceptance: a payment whose notice was lost is found, and its order delivered once.
test("confirms a payment without a notice and delivers its order once", async () => {
  const { order, run, deliveries, payments: p } = await paidWithoutNotice();
  const first = await run();
  expect(first.status).toBe(200);
  expect(await first.json()).toEqual({ confirmed: 1, incidents: 0, fulfilled: 1 });
  expect(await p.sdk.getOrderStatus(order.id)).toEqual({ state: "paid" });
  expect(await deliveries()).toBe(1);
  expect(await (await run()).json()).toEqual({ confirmed: 0, incidents: 0, fulfilled: 0 });
});

describe("the scheduled job", () => {
  test("answers 401 without the secret and never reaches the SDK", async () => {
    const { run, cron, payments: p } = await paidWithoutNotice();
    for (const authorization of ["", "Bearer", `Bearer ${SECRET}x`, `Bearer ${SECRET.slice(1)}`, SECRET]) {
      const refused = await run(cron(), authorization);
      expect(refused.status, authorization).toBe(401);
      expect(refused.headers.get("Cache-Control")).toBe("private, no-store");
    }
    expect(await p.sdk.takeOrdersToFulfill(10)).toEqual([]);
  });

  test("delivers once when two runs overlap", async () => {
    const { run, deliveries } = await paidWithoutNotice();
    const bodies = await Promise.all(
      [run(), run()].map(async (r) => (await r).json() as Promise<{ fulfilled: number }>),
    );
    expect(bodies.reduce((sum, b) => sum + b.fulfilled, 0)).toBe(1);
    expect(await deliveries()).toBe(1);
  });

  test("delivers once when a run crashes between the delivery and its acknowledgement", async () => {
    const { run, cron, repository, deliveries, payments: p } = await paidWithoutNotice();
    const crashing = cron(async (id) => {
      await repository.markFulfilled(id);
      throw new Error("the process died before acknowledging");
    });
    await expect(run(crashing)).rejects.toThrow();
    expect(await deliveries()).toBe(1);
    // The lease expires and the order comes back; the delivery does not repeat.
    nowMs += 6 * 60_000;
    expect(await (await run()).json()).toMatchObject({ fulfilled: 0 });
    expect(await deliveries()).toBe(1);
    expect(await p.sdk.takeOrdersToFulfill(10)).toEqual([]);
  });

  test("delivers on a later run an order whose delivery failed before taking effect", async () => {
    const { run, cron, deliveries } = await paidWithoutNotice();
    const failing = cron(() => Promise.reject(new Error("the delivery service is down")));
    await expect(run(failing)).rejects.toThrow();
    expect(await deliveries()).toBe(0);
    nowMs += 6 * 60_000;
    expect(await (await run()).json()).toMatchObject({ fulfilled: 1 });
    expect(await deliveries()).toBe(1);
  });

  test("compares the cron secret in constant time", () => {
    const source = readFileSync(new URL("../../src/pagaqr/cron.ts", import.meta.url), "utf8");
    const compare = /export function sameSecret[\s\S]*?\n}/.exec(source)?.[0] ?? "";
    expect(compare).toContain("timingSafeEqual(");
    expect(compare).not.toMatch(/[!=]==?/);
  });

  test("is scheduled every minute by the Vercel adapter", () => {
    const config = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")) as {
      crons: { path: string; schedule: string }[];
    };
    expect(config.crons).toEqual([{ path: "/api/pagaqr/cron", schedule: "* * * * *" }]);
  });
});
