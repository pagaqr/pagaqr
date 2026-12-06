import { describe, expect, test } from "vitest";
import { POST as realPost } from "../../src/app/api/store/orders/route.js";
import { loadCatalog, type Catalog } from "../../src/store/catalog.js";
import { createInMemoryOrderRepository } from "../../src/store/order-repository.js";
import { createOrderRoutes } from "../../src/store/order-routes.js";
import { createOrderService, type OrderService } from "../../src/store/order-service.js";
import { fixtureCatalog } from "../fixtures/catalog.js";

const request = (body: unknown) =>
  new Request("http://localhost/api/store/orders", {
    method: "POST",
    headers: { "content-type": "application/json", Origin: "http://localhost" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

/** Routes over a fresh in-memory store, counting how many times the service is asked to create. */
const store = (catalog: Catalog = fixtureCatalog()) => {
  const service = createOrderService(createInMemoryOrderRepository(), catalog);
  const calls = { create: 0 };
  const counting: OrderService = {
    ...service,
    create: (items) => {
      calls.create += 1;
      return service.create(items);
    },
  };
  const routes = createOrderRoutes(counting);
  return { calls, post: (body: unknown) => routes.POST(request(body)) };
};

const product = (id: string, priceCentavos: number) => ({
  id,
  name: id,
  description: "x",
  priceCentavos,
  image: `/products/${id}.svg`,
});

describe("creating an order through the route", () => {
  test("returns the total computed from the catalog", async () => {
    const response = await store().post({ items: [{ productId: "p-taza", quantity: 2 }] });
    expect(response.status).toBe(201);
    const order = (await response.json()) as { id: string; version: number; totalCentavos: number };
    expect(order.totalCentavos).toBe(30000);
    expect(order.version).toBe(1);
    expect(order.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  test("creates nothing when the body is rejected", async () => {
    const { calls, post } = store();
    for (const body of [
      { items: [{ productId: "p-taza", quantity: 2, price: 1 }] },
      { items: [{ productId: "p-taza", quantity: 2, total: 1 }] },
      { items: [{ productId: "p-taza", quantity: 2 }], price: 1 },
      { items: [{ productId: "p-taza", quantity: 2 }], total: 1 },
      { items: [1] },
      { items: [{ productId: 5, quantity: 1 }] },
      {},
      [],
      "{not json",
    ])
      expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    expect(calls.create).toBe(0);
  });

  test("rejects unknown and repeated products, bad quantities and empty orders", async () => {
    const { post } = store();
    const bad = [
      { items: [{ productId: "p-nope", quantity: 1 }] },
      {
        items: [
          { productId: "p-taza", quantity: 1 },
          { productId: "p-taza", quantity: 1 },
        ],
      },
      ...[0, 11, 1.5].map((quantity) => ({ items: [{ productId: "p-taza", quantity }] })),
      { items: [{ productId: "p-taza", quantity: "2" }] },
      { items: [] },
    ];
    for (const body of bad) expect((await post(body)).status, JSON.stringify(body)).toBe(400);
  });

  test("accepts quantities of 1 and 10", async () => {
    const { post } = store();
    for (const quantity of [1, 10])
      expect((await post({ items: [{ productId: "p-taza", quantity }] })).status).toBe(201);
  });

  test("accepts 20 distinct lines and rejects 21", async () => {
    const products = Array.from({ length: 21 }, (_, i) => product(`p-${i}`, 100));
    const { post } = store(loadCatalog(products));
    const lines = (n: number) => products.slice(0, n).map((p) => ({ productId: p.id, quantity: 1 }));
    expect((await post({ items: lines(20) })).status).toBe(201);
    expect((await post({ items: lines(21) })).status).toBe(400);
  });

  test("accepts a total of exactly the maximum charge and rejects one cent more", async () => {
    const { post } = store(loadCatalog([product("p-max", 10_000_000), product("p-cent", 1)]));
    const max = [{ productId: "p-max", quantity: 10 }];
    expect((await post({ items: max })).status).toBe(201);
    expect((await post({ items: [...max, { productId: "p-cent", quantity: 1 }] })).status).toBe(400);
  });

  test("serves the real catalog through the route Next loads", async () => {
    const response = await realPost(request({ items: [{ productId: "taza-barro", quantity: 2 }] }));
    expect(response.status).toBe(201);
    expect(((await response.json()) as { totalCentavos: number }).totalCentavos).toBe(17000);
  });
});

test("replays a concurrent keyed order only for the same buyer and creation input", async () => {
  const repo = createInMemoryOrderRepository();
  const { POST } = createOrderRoutes(createOrderService(repo, fixtureCatalog()));
  const token = Buffer.alloc(32, 17).toString("base64url");
  const cookie = "pagaqr_buyer=" + "a".repeat(22);
  function post(quantity = 1, owner = cookie, key = token) {
    return POST(
      new Request("http://localhost/api/store/orders", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          cookie: owner,
          "idempotency-key": key,
        },
        body: JSON.stringify({ items: [{ productId: "p-taza", quantity }] }),
      }),
    );
  }
  const responses = await Promise.all([post(), post()]);
  expect(responses.map(({ status }) => status)).toEqual([201, 201]);
  const first = (await responses[0].json()) as { id: string };
  expect(await responses[1].json()).toEqual(first);
  expect((await post(2)).status).toBe(409);
  const other = await post(1, "pagaqr_buyer=" + "b".repeat(22));
  expect(other.status).toBe(201);
  expect(((await other.json()) as { id: string }).id).not.toBe(first.id);
  expect((await post(1, "")).status).toBe(400);
  expect((await post(1, cookie, "short")).status).toBe(400);
});
