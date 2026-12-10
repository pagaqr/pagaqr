import { migrate } from "@pagaqr/postgres";
import { expect, test, vi } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import {
  createPostgresOrderRepository,
  hasOrderAcceptance,
  migrateStore,
  readPostgresOrderSnapshot,
} from "../../src/store/postgres-orders";
import { storeTerms } from "../../src/store/store-terms";
import { createOrderService } from "../../src/store/order-service";
import { createOrderRoutes } from "../../src/store/order-routes";
import { fixtureCatalog } from "../fixtures/catalog";

test("records only the exact accepted quote and retains it when the order changes", async () => {
  const db = await isolatedDatabase();
  try {
    await migrate(db.pool);
    await migrateStore(db.pool);
    const repo = createPostgresOrderRepository(db.pool);
    const service = createOrderService(repo, fixtureCatalog());
    const routes = createOrderRoutes(service);
    const items = [{ productId: "p-taza", quantity: 2 }];
    const request = (totalCentavos: number, termsVersion = "2026-12-04") =>
      new Request("http://localhost/api/store/orders", {
        method: "POST",
        headers: { Origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({ items, acceptedOffer: { totalCentavos, termsVersion } }),
      });
    const created = await routes.POST(request(30000));
    expect(created.status).toBe(201);
    const order = (await created.json()) as { id: string; version: number };
    const receipts = async () =>
      (await db.pool.query<{ acceptance: unknown }>("SELECT acceptance FROM store_orders ORDER BY order_id"))
        .rows;
    const snapshot = await receipts();
    expect(snapshot).toEqual([
      {
        acceptance: {
          orderVersion: 1,
          totalCentavos: 30000,
          termsVersion: "2026-12-04",
          acceptedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) as unknown,
        },
      },
    ]);
    expect((await routes.POST(request(29999))).status).toBe(409);
    expect((await routes.POST(request(30000, "superseded"))).status).toBe(409);
    const cookie = (created.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    const changed = await routes.PATCH(
      new Request("http://localhost/api/store/orders/" + order.id, {
        method: "PATCH",
        headers: { Origin: "http://localhost", cookie, "content-type": "application/json" },
        body: JSON.stringify({ items: [{ productId: "p-taza", quantity: 1 }] }),
      }),
      { params: Promise.resolve({ orderId: order.id }) },
    );
    expect(changed.status).toBe(200);
    expect(await changed.json()).toMatchObject({ version: 2, totalCentavos: 15000 });
    expect(await receipts()).toEqual(snapshot);
    expect((await db.pool.query("SELECT count(*)::int AS count FROM pagaqr_attempts")).rows).toEqual([
      { count: 0 },
    ]);
  } finally {
    await db.dispose();
  }
});

test("shares a single accepted creation across two order handlers using Postgres", async () => {
  const db = await isolatedDatabase();
  try {
    await migrateStore(db.pool);
    const handler = () =>
      createOrderRoutes(createOrderService(createPostgresOrderRepository(db.pool), fixtureCatalog()));
    const request = () =>
      new Request("http://localhost/api/store/orders", {
        method: "POST",
        headers: {
          Origin: "http://localhost",
          "content-type": "application/json",
          "idempotency-key": Buffer.alloc(32, 23).toString("base64url"),
          cookie: "pagaqr_buyer=" + "a".repeat(22),
        },
        body: JSON.stringify({
          items: [{ productId: "p-taza", quantity: 1 }],
          acceptedOffer: { termsVersion: "2026-12-04", totalCentavos: 15000 },
        }),
      });
    const [a, b] = await Promise.all([handler().POST(request()), handler().POST(request())]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(await a.json()).toEqual(await b.json());
    expect((await db.pool.query("SELECT count(*)::int AS count FROM store_orders")).rows).toEqual([
      { count: 1 },
    ]);
  } finally {
    await db.dispose();
  }
});

test("keeps the accepted delivery terms and refuses to charge them once the merchant changes them", async () => {
  const db = await isolatedDatabase();
  try {
    await migrate(db.pool);
    await migrateStore(db.pool);
    vi.stubEnv("PAGAQR_ENVIRONMENT", "production");
    vi.stubEnv("PAGAQR_DELIVERY_TERMS", "Entrega en persona el mismo día.");
    const repo = createPostgresOrderRepository(db.pool);
    const service = createOrderService(repo, fixtureCatalog());
    const items = [{ productId: "p-taza", quantity: 1 }];
    const accepted = { termsVersion: storeTerms()?.version ?? "", totalCentavos: 15000 };
    expect(await service.create(items, undefined, { ...accepted, termsVersion: "2026-12-04" })).toMatchObject(
      {
        ok: false,
        error: { kind: "conflict" },
      },
    );
    const created = await service.create(items, undefined, accepted);
    if (!created.ok) throw new Error("expected an order");
    const stored = await repo.get(created.value.id);
    expect(stored?.acceptance).toMatchObject({
      ...accepted,
      deliveryTerms: "Entrega en persona el mismo día.",
    });
    const snapshot = await readPostgresOrderSnapshot(db.pool, created.value.id);
    if (!snapshot) throw new Error("expected a snapshot");
    expect(await hasOrderAcceptance(db.pool, snapshot)).toBe(true);
    vi.stubEnv("PAGAQR_DELIVERY_TERMS", "Envío en cinco días.");
    expect(await hasOrderAcceptance(db.pool, snapshot)).toBe(false);
    vi.stubEnv("PAGAQR_DELIVERY_TERMS", undefined);
    expect(await hasOrderAcceptance(db.pool, snapshot)).toBe(false);
  } finally {
    vi.unstubAllEnvs();
    await db.dispose();
  }
});
