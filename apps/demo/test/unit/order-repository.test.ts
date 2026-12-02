import { describe, expect, test } from "vitest";
import { createInMemoryOrderRepository } from "../../src/store/order-repository.js";
import { changeOrder, createOrder } from "../../src/store/orders.js";
import { newOrderId } from "../../src/store/order-id.js";
import { fixtureCatalog } from "../fixtures/catalog.js";

const catalog = fixtureCatalog();
const open = () => {
  const result = createOrder(newOrderId(), catalog, [{ productId: "p-taza", quantity: 1 }]);
  if (!result.ok) throw new Error("expected an order");
  return result.value;
};

describe("in-memory order repository", () => {
  test("replaces an order only from the version it read", async () => {
    const repo = createInMemoryOrderRepository();
    const order = open();
    await repo.insert(order);
    const changed = changeOrder(order, catalog, [{ productId: "p-taza", quantity: 2 }]);
    if (!changed.ok) throw new Error("expected a change");
    expect(await repo.replace(changed.value, 1)).toBe(true);
    const stale = changeOrder(order, catalog, [{ productId: "p-playera", quantity: 1 }]);
    if (!stale.ok) throw new Error("expected a change");
    expect(await repo.replace(stale.value, 1)).toBe(false);
    expect((await repo.get(order.id))?.totalCentavos).toBe(30000);
  });

  test("never inserts the same id twice", async () => {
    const repo = createInMemoryOrderRepository();
    const order = open();
    expect(await repo.insert(order)).toBe(true);
    expect(await repo.insert(order)).toBe(false);
  });
});
