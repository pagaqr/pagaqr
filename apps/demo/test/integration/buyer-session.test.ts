import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createInMemoryOrderRepository } from "../../src/store/order-repository.js";
import { createOrderRoutes } from "../../src/store/order-routes.js";
import { createOrderService } from "../../src/store/order-service.js";
import { fixtureCatalog } from "../fixtures/catalog.js";

// The cookie the page reads from Next's request context.
let pageCookie: string | undefined;
let pageCookieName = "pagaqr_buyer";
vi.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) =>
        pageCookie === undefined || name !== pageCookieName ? undefined : { value: pageCookie },
    }),
}));

const ORIGIN = "http://localhost:3000";
const ITEMS = { items: [{ productId: "p-taza", quantity: 1 }] };

function store() {
  const service = createOrderService(createInMemoryOrderRepository(), fixtureCatalog());
  const routes = createOrderRoutes(service);
  const post = (cookie?: string, origin = ORIGIN) =>
    routes.POST(
      new Request(origin + "/api/store/orders", {
        method: "POST",
        headers: { "content-type": "application/json", Origin: origin, ...(cookie ? { cookie } : {}) },
        body: JSON.stringify(ITEMS),
      }),
    );
  const patch = (orderId: string, cookie?: string) =>
    routes.PATCH(
      new Request(ORIGIN + "/api/store/orders/" + orderId, {
        method: "PATCH",
        headers: { "content-type": "application/json", Origin: ORIGIN, ...(cookie ? { cookie } : {}) },
        body: JSON.stringify({ cancel: true }),
      }),
      { params: Promise.resolve({ orderId }) },
    );
  return { service, post, patch };
}

const sessionOf = (response: Response) =>
  /pagaqr_buyer=([^;]+)/.exec(response.headers.get("set-cookie") ?? "")?.[1];
const idOf = async (response: Response) => ((await response.json()) as { id: string }).id;

beforeEach(() => {
  pageCookie = undefined;
  pageCookieName = "pagaqr_buyer";
});

afterEach(() => vi.unstubAllEnvs());

// Acceptance: an order belongs to the session that created it.
test("hides an order from any other session", async () => {
  const { post, patch } = store();
  const created = await post();
  const session = sessionOf(created);
  const id = await idOf(created);
  expect(session).toMatch(/^[A-Za-z0-9_-]{22}$/);
  expect((await patch(id, "pagaqr_buyer=" + "B".repeat(22))).status).toBe(404);
  expect((await patch(id)).status).toBe(404);
  expect((await patch(id, "pagaqr_buyer=" + session)).status).toBe(200);
});

describe("the buyer session", () => {
  test("is born with the first order as a secure, script-proof cookie", async () => {
    const cookie = (await store().post()).headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^pagaqr_buyer=[A-Za-z0-9_-]{22}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+$/);
    expect(cookie).not.toMatch(/Domain|Secure/);
  });

  test("is marked Secure on an HTTPS store", async () => {
    vi.stubEnv("PAGAQR_STORE_ORIGIN", "https://demo.example.mx");
    const cookie = (await store().post(undefined, "https://demo.example.mx")).headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/; Secure$/);
  });

  test("carries the __Host- prefix over HTTPS and reads only that name there", async () => {
    vi.stubEnv("PAGAQR_STORE_ORIGIN", "https://demo.example.mx");
    const { service, post } = store();
    const created = await post(undefined, "https://demo.example.mx");
    const cookie = created.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^__Host-pagaqr_buyer=[A-Za-z0-9_-]{22}; Path=\/;/);
    expect(cookie).not.toMatch(/Domain/);
    const session = /=([^;]+)/.exec(cookie)?.[1] ?? "";
    const id = await idOf(created);
    const { createOrderAccess } = await import("../../src/pagaqr/access");
    const access = createOrderAccess((orderId) => service.ownerOf(orderId));
    const request = (header: string) =>
      new Request("https://demo.example.mx/x", { headers: { cookie: header } });
    expect(await access(request("__Host-pagaqr_buyer=" + session), id as never)).not.toBe(false);
    // A cookie without the prefix could have been planted from a parent domain.
    expect(await access(request("pagaqr_buyer=" + session), id as never)).toBe(false);
  });

  test("keeps the session the buyer already has", async () => {
    const { service, post } = store();
    const first = await post();
    const session = sessionOf(first) ?? "";
    const second = await post("pagaqr_buyer=" + session);
    expect(second.headers.get("set-cookie")).toBeNull();
    const [a, b] = [await idOf(first), await idOf(second)];
    expect(await service.ownerOf(a as never)).toBe(await service.ownerOf(b as never));
  });

  test("replaces a malformed cookie with a new session instead of adopting it", async () => {
    for (const value of ["A".repeat(21), "A".repeat(23), "A+/".repeat(7) + "A"]) {
      const created = await store().post("pagaqr_buyer=" + value);
      expect(created.headers.has("set-cookie"), value).toBe(true);
      expect(sessionOf(created), value).toMatch(/^[A-Za-z0-9_-]{22}$/);
    }
  });

  test("stores only a digest of the session, never the session or the order in it", async () => {
    const { service, post } = store();
    const created = await post();
    const session = sessionOf(created) ?? "";
    const id = await idOf(created);
    const owner = await service.ownerOf(id as never);
    expect(owner).toMatch(/^[0-9a-f]{64}$/);
    expect(owner).not.toContain(session);
    expect(session).not.toContain(id);
  });

  test.each([
    "pagaqr_buyer=" + "A".repeat(21),
    "pagaqr_buyer=" + "A".repeat(23),
    "pagaqr_buyer=" + "A+/".repeat(7) + "A",
    "pagaqr_buyer=",
  ])("refuses a malformed cookie %s without throwing", async (cookie) => {
    const { post, patch } = store();
    const id = await idOf(await post());
    expect((await patch(id, cookie)).status).toBe(404);
  });
});

describe("the order page and the payment routes follow the same session", () => {
  test("shows the order only to its session, with the same not found as an unknown order", async () => {
    vi.resetModules();
    const { orderService, orderRepository } = await import("../../src/store/instance");
    const { default: OrderPage } = await import("../../src/app/pedido/[orderId]/page");
    const { newBuyerSession, buyerSessionHash } = await import("../../src/store/buyer-session");
    const session = newBuyerSession();
    const created = await orderService.create(
      [{ productId: "taza-barro", quantity: 1 }],
      buyerSessionHash(session),
    );
    if (!created.ok) throw new Error("expected an order");
    const outcome = async (orderId: string) => {
      try {
        return renderToStaticMarkup(await OrderPage({ params: Promise.resolve({ orderId }) }));
      } catch (error) {
        return (error as { digest?: string }).digest ?? "error";
      }
    };
    pageCookie = session;
    expect(await outcome(created.value.id)).toContain("Taza de barro");
    const detailedRead = vi.spyOn(orderRepository, "get");
    const unknown = await outcome("AAAAAAAAAAAAAAAAAAAAAA");
    expect(unknown).toMatch(/404/);
    pageCookie = undefined;
    expect(await outcome(created.value.id)).toBe(unknown);
    pageCookie = newBuyerSession();
    expect(await outcome(created.value.id)).toBe(unknown);
    expect(detailedRead).not.toHaveBeenCalled();
    detailedRead.mockRestore();
  });

  test("authorizes the payment routes for the owning session only", async () => {
    const { service, post } = store();
    const created = await post();
    const session = sessionOf(created) ?? "";
    const id = await idOf(created);
    const { createOrderAccess } = await import("../../src/pagaqr/access");
    const access = createOrderAccess((orderId) => service.ownerOf(orderId));
    const request = (cookie?: string) => new Request(ORIGIN + "/x", { headers: cookie ? { cookie } : {} });
    const granted = await access(request("pagaqr_buyer=" + session), id as never);
    expect(granted && granted.sessionId).toMatch(/^[0-9a-f]{64}$/);
    expect(await access(request("pagaqr_buyer=" + session), id as never)).toEqual(granted);
    expect(await access(request(), id as never)).toBe(false);
    expect(await access(request("pagaqr_buyer=" + "C".repeat(22)), id as never)).toBe(false);
  });
});

describe("changes to an order come only from the store's own pages", () => {
  test("refuses to create or change an order from another origin, or without one", async () => {
    const { post, patch } = store();
    const created = await post();
    const id = await idOf(created);
    const cookie = "pagaqr_buyer=" + (sessionOf(created) ?? "");
    const routes = createOrderRoutes(createOrderService(createInMemoryOrderRepository(), fixtureCatalog()));
    for (const origin of ["http://evil.example", "null", undefined]) {
      const headers: Record<string, string> = { "content-type": "application/json", cookie };
      if (origin) headers["Origin"] = origin;
      const creation = await routes.POST(
        new Request(ORIGIN + "/api/store/orders", { method: "POST", headers, body: JSON.stringify(ITEMS) }),
      );
      expect(creation.status, String(origin)).toBe(403);
      const change = await routes.PATCH(
        new Request(ORIGIN + "/api/store/orders/" + id, {
          method: "PATCH",
          headers,
          body: JSON.stringify({ cancel: true }),
        }),
        { params: Promise.resolve({ orderId: id }) },
      );
      expect(change.status, String(origin)).toBe(403);
    }
    expect((await patch(id, cookie)).status).toBe(200);
  });
});

test("loads the buyer page using the HTTPS host cookie, and never the plain one there", async () => {
  vi.resetModules();
  const { orderService } = await import("../../src/store/instance");
  const { default: OrderPage } = await import("../../src/app/pedido/[orderId]/page");
  const { newBuyerSession, buyerSessionHash } = await import("../../src/store/buyer-session");
  const session = newBuyerSession();
  const created = await orderService.create(
    [{ productId: "taza-barro", quantity: 1 }],
    buyerSessionHash(session),
  );
  if (!created.ok) throw new Error("expected an order");
  const outcome = async () => {
    try {
      return renderToStaticMarkup(
        await OrderPage({ params: Promise.resolve({ orderId: created.value.id }) }),
      );
    } catch (error) {
      return (error as { digest?: string }).digest ?? "error";
    }
  };
  vi.stubEnv("PAGAQR_STORE_ORIGIN", "https://demo.example.mx");
  pageCookie = session;
  pageCookieName = "__Host-pagaqr_buyer";
  expect(await outcome()).toContain("Taza de barro");
  // The plain name could have been planted from a parent domain: over HTTPS it opens nothing.
  pageCookieName = "pagaqr_buyer";
  expect(await outcome()).toMatch(/404/);
});

describe("the store's public origin, as the browser sees it", () => {
  test("accepts the Origin of the public host even when the server sees an internal URL", async () => {
    const routes = createOrderRoutes(createOrderService(createInMemoryOrderRepository(), fixtureCatalog()));
    const create = (headers: Record<string, string>) =>
      routes.POST(
        new Request("http://localhost:3000/api/store/orders", {
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
          body: JSON.stringify(ITEMS),
        }),
      );
    expect((await create({ host: "127.0.0.1:3110", Origin: "http://127.0.0.1:3110" })).status).toBe(403);
    vi.stubEnv("PAGAQR_STORE_ORIGIN", "https://demo.example.mx");
    const proxied = await create({
      host: "internal:3000",
      "x-forwarded-host": "demo.example.mx",
      "x-forwarded-proto": "https",
      Origin: "https://demo.example.mx",
    });
    expect(proxied.status).toBe(201);
    // Over HTTPS as the browser sees it, the cookie takes the __Host- prefix.
    expect(proxied.headers.get("set-cookie")).toMatch(/^__Host-pagaqr_buyer=.*; Secure$/);
    expect((await create({ host: "127.0.0.1:3110", Origin: "http://localhost:3000" })).status).toBe(403);
  });
});

test("uses the configured HTTPS origin even when a proxy header disagrees", async () => {
  vi.stubEnv("PAGAQR_STORE_ORIGIN", "https://demo.example.mx");
  try {
    const routes = createOrderRoutes(createOrderService(createInMemoryOrderRepository(), fixtureCatalog()));
    const send = (origin: string) =>
      routes.POST(
        new Request("http://internal:3000/api/store/orders", {
          method: "POST",
          headers: {
            Origin: origin,
            "content-type": "application/json",
            "x-forwarded-host": "other.example.test",
            "x-forwarded-proto": "https",
          },
          body: JSON.stringify(ITEMS),
        }),
      );
    expect((await send("https://other.example.test")).status).toBe(403);
    const own = await send("https://demo.example.mx");
    expect(own.status).toBe(201);
    expect(own.headers.get("set-cookie")).toMatch(/^__Host-/);
  } finally {
    vi.unstubAllEnvs();
  }
});

test("never creates an order from a JSON stream beyond the byte limit", async () => {
  const routes = createOrderRoutes(createOrderService(createInMemoryOrderRepository(), fixtureCatalog()));
  const request = new Request(ORIGIN + "/api/store/orders", {
    method: "POST",
    headers: { Origin: ORIGIN, "content-type": "application/json" },
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(" ".repeat(16_384)));
        controller.enqueue(new TextEncoder().encode(JSON.stringify(ITEMS)));
        controller.close();
      },
    }),
    duplex: "half",
  } as RequestInit);
  expect((await routes.POST(request)).status).toBe(400);
});
