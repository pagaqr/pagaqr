import { describe, expect, test } from "vitest";
import { PATCH as realPatch } from "../../src/app/api/store/orders/[orderId]/route.js";
import { POST as realPost } from "../../src/app/api/store/orders/route.js";
import { createInMemoryOrderRepository } from "../../src/store/order-repository.js";
import { createOrderRoutes } from "../../src/store/order-routes.js";
import { toOrderId } from "../../src/store/order-id.js";
import { createOrderService } from "../../src/store/order-service.js";
import { fixtureCatalog } from "../fixtures/catalog.js";

const never = (): never => {
  throw new Error("expected a valid order id");
};

interface Body {
  id: string;
  version: number;
  totalCentavos: number;
  cancelled: boolean;
}

/** The buyer cookie a creation hands out, as the browser would send it back. */
const cookieOf = (response: Response) => (response.headers.get("set-cookie") ?? "").split(";")[0] ?? "";

const store = () => {
  const repo = createInMemoryOrderRepository();
  const routes = createOrderRoutes(createOrderService(repo, fixtureCatalog()));
  let cookie = "";
  const create = async () => {
    const response = await routes.POST(
      new Request("http://localhost/api/store/orders", {
        method: "POST",
        headers: { Origin: "http://localhost" },
        body: JSON.stringify({ items: [{ productId: "p-taza", quantity: 1 }] }),
      }),
    );
    cookie = cookieOf(response);
    return ((await response.json()) as Body).id;
  };
  const patch = (id: string, body: unknown) =>
    routes.PATCH(
      new Request(`http://localhost/api/store/orders/${id}`, {
        method: "PATCH",
        headers: { Origin: "http://localhost", cookie },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ orderId: id }) },
    );
  return { create, patch, repo };
};

describe("changing an order through the route", () => {
  test("increments the version on every change", async () => {
    const { create, patch } = store();
    const id = await create();
    const response = await patch(id, { items: [{ productId: "p-taza", quantity: 3 }] });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ version: 2, totalCentavos: 45000 });
  });

  test("cancels, and a cancelled order no longer changes", async () => {
    const { create, patch } = store();
    const id = await create();
    await patch(id, { items: [{ productId: "p-taza", quantity: 2 }] });
    const cancelled = await patch(id, { cancel: true });
    expect(cancelled.status).toBe(200);
    expect(await cancelled.json()).toMatchObject({ version: 3, cancelled: true });
    expect((await patch(id, { items: [{ productId: "p-taza", quantity: 1 }] })).status).toBe(409);
    expect((await patch(id, { cancel: true })).status).toBe(409);
  });

  test("rejects a change outside the limits and keeps the version", async () => {
    const { create, patch } = store();
    const id = await create();
    for (const body of [
      { items: [{ productId: "p-taza", quantity: 11 }] },
      { items: [{ productId: "p-taza", quantity: 1 }], cancel: true },
      { cancel: false },
      [],
      { items: "x" },
    ])
      expect((await patch(id, body)).status, JSON.stringify(body)).toBe(400);
    const same = (await (await patch(id, { items: [{ productId: "p-taza", quantity: 1 }] })).json()) as Body;
    expect(same.version).toBe(1);
  });

  test("rejects a change computed from a stale version", async () => {
    const { create, patch, repo } = store();
    const id = await create();
    const responses = await Promise.all([
      patch(id, { items: [{ productId: "p-taza", quantity: 2 }] }),
      patch(id, { items: [{ productId: "p-playera", quantity: 1 }] }),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const won = (await responses.find((r) => r.status === 200)?.json()) as Body;
    expect(won.version).toBe(2);
    const stored = await repo.get(toOrderId(id) ?? never());
    expect(stored).toMatchObject({ version: 2, totalCentavos: won.totalCentavos });
  });

  test("answers the same 404 for an unknown or malformed id", async () => {
    const { patch } = store();
    const unknown = await patch("AAAAAAAAAAAAAAAAAAAAAA", { cancel: true });
    const malformed = await patch("..%2Fetc", { cancel: true });
    expect(unknown.status).toBe(404);
    expect(malformed.status).toBe(404);
    expect(await malformed.text()).toBe(await unknown.text());
  });

  test("changes a real order through the route Next loads", async () => {
    const created = await realPost(
      new Request("http://localhost/api/store/orders", {
        method: "POST",
        headers: { Origin: "http://localhost" },
        body: JSON.stringify({ items: [{ productId: "taza-barro", quantity: 1 }] }),
      }),
    );
    const { id } = (await created.json()) as Body;
    const changed = await realPatch(
      new Request(`http://localhost/api/store/orders/${id}`, {
        method: "PATCH",
        headers: { Origin: "http://localhost", cookie: cookieOf(created) },
        body: JSON.stringify({ items: [{ productId: "taza-barro", quantity: 3 }] }),
      }),
      { params: Promise.resolve({ orderId: id }) },
    );
    expect(await changed.json()).toMatchObject({ version: 2, totalCentavos: 25500 });
  });
});
