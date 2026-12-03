import { describe, expect, test } from "vitest";
import type { OrderRepository } from "../../src/store/order-repository";
import { newOrderId } from "../../src/store/order-id";
import { cancelOrder, changeOrder, createOrder, type Order } from "../../src/store/orders";
import { fixtureCatalog } from "../fixtures/catalog";

const catalog = fixtureCatalog();

export function openOrder(quantity = 1): Order {
  const result = createOrder(newOrderId(), catalog, [{ productId: "p-taza", quantity }]);
  if (!result.ok) throw new Error("expected an order");
  return result.value;
}

function changed(order: Order, productId: string, quantity: number): Order {
  const result = changeOrder(order, catalog, [{ productId, quantity }]);
  if (!result.ok) throw new Error("expected a change");
  return result.value;
}

/** What every order repository of the store promises, whichever storage it uses. */
export function orderRepositoryContract(name: string, make: () => Promise<OrderRepository>) {
  describe(`${name} order repository`, () => {
    test("returns an order exactly as it was stored", async () => {
      const repo = await make();
      const order = openOrder(3);
      expect(await repo.insert(order)).toBe(true);
      expect(await repo.get(order.id)).toEqual(order);
    });

    test("knows nothing of an order it never stored", async () => {
      expect(await (await make()).get(newOrderId())).toBeUndefined();
    });

    test("never inserts the same id twice", async () => {
      const repo = await make();
      const order = openOrder();
      expect(await repo.insert(order)).toBe(true);
      expect(await repo.insert(changed(order, "p-playera", 1))).toBe(false);
      expect(await repo.get(order.id)).toEqual(order);
    });

    test("replaces an order only from the version it read", async () => {
      const repo = await make();
      const order = openOrder();
      await repo.insert(order);
      expect(await repo.replace(changed(order, "p-taza", 2), 1)).toBe(true);
      expect(await repo.replace(changed(order, "p-playera", 1), 1)).toBe(false);
      expect(await repo.get(order.id)).toMatchObject({ version: 2, totalCentavos: 30000 });
    });

    test("keeps the digest of the session that owns an order, and no owner for one without it", async () => {
      const repo = await make();
      const [owned, orphan] = [openOrder(), openOrder()];
      const owner = "a".repeat(64);
      await repo.insert(owned, owner);
      await repo.insert(orphan);
      expect(await repo.ownerOf(owned.id)).toBe(owner);
      expect(await repo.ownerOf(orphan.id)).toBeUndefined();
      expect(await repo.ownerOf(newOrderId())).toBeUndefined();
    });

    test("records a delivery only the first time", async () => {
      const repo = await make();
      const order = openOrder();
      await repo.insert(order);
      expect(await repo.markFulfilled(order.id)).toBe(true);
      expect(await repo.markFulfilled(order.id)).toBe(false);
      expect(await repo.markFulfilled(newOrderId())).toBe(false);
    });

    test("keeps a cancellation", async () => {
      const repo = await make();
      const order = openOrder();
      await repo.insert(order);
      const cancelled = cancelOrder(order);
      if (!cancelled.ok) throw new Error("expected a cancellation");
      expect(await repo.replace(cancelled.value, 1)).toBe(true);
      expect(await repo.get(order.id)).toMatchObject({ version: 2, cancelled: true });
    });
  });
}
