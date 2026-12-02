import { describe, expect, test } from "vitest";
import {
  ORDER_LIMITS,
  cancelOrder,
  changeOrder,
  createOrder,
  type ItemInput,
} from "../../src/store/orders.js";
import { newOrderId } from "../../src/store/order-id.js";
import { fixtureCatalog } from "../fixtures/catalog.js";

const catalog = fixtureCatalog();
const create = (items: readonly ItemInput[]) => createOrder(newOrderId(), catalog, items);
const created = (items: readonly ItemInput[]) => {
  const result = create(items);
  if (!result.ok) throw new Error(`expected an order, got ${result.error.kind}`);
  return result.value;
};
const rejected = (items: unknown) => {
  const result = create(items as readonly ItemInput[]);
  return !result.ok && result.error.kind === "invalid";
};

describe("creating an order", () => {
  test("computes every line and the total from the catalog", () => {
    const order = created([{ productId: "p-taza", quantity: 2 }]);
    expect(order.totalCentavos).toBe(30000);
    expect(order.version).toBe(1);
    expect(order.cancelled).toBe(false);
    expect(order.lines).toEqual([
      { productId: "p-taza", name: "Taza", quantity: 2, unitPriceCentavos: 15000, subtotalCentavos: 30000 },
    ]);
  });

  test("ignores any price sent by the browser", () => {
    const items = [{ productId: "p-taza", quantity: 2, unitPrice: 1, price: 1 }] as unknown as ItemInput[];
    expect(created(items).totalCentavos).toBe(30000);
    expect(created(items).lines[0]?.unitPriceCentavos).toBe(15000);
  });

  test("accepts a quantity of 1 and of 10 and rejects 0, 11, fractions and strings", () => {
    expect(created([{ productId: "p-taza", quantity: 1 }]).totalCentavos).toBe(15000);
    expect(created([{ productId: "p-taza", quantity: ORDER_LIMITS.maxQuantity }]).totalCentavos).toBe(150000);
    for (const quantity of [0, 11, 1.5, "2", -1])
      expect(rejected([{ productId: "p-taza", quantity }])).toBe(true);
  });

  test("rejects an unknown product and a product repeated in two lines", () => {
    expect(rejected([{ productId: "p-nope", quantity: 1 }])).toBe(true);
    expect(
      rejected([
        { productId: "p-taza", quantity: 1 },
        { productId: "p-taza", quantity: 1 },
      ]),
    ).toBe(true);
  });

  test("accepts 20 distinct lines and rejects 21", () => {
    const products = Array.from({ length: 21 }, (_, i) => ({
      id: `p-${i}`,
      name: `P${i}`,
      description: "x",
      priceCentavos: 100,
      image: `/products/p-${i}.svg`,
    }));
    const big = { products, find: (id: string) => products.find((p) => p.id === id) };
    const lines = (n: number) => products.slice(0, n).map((p) => ({ productId: p.id, quantity: 1 }));
    expect(createOrder(newOrderId(), big, lines(20)).ok).toBe(true);
    expect(createOrder(newOrderId(), big, lines(21)).ok).toBe(false);
  });

  test("rejects an item that is not an object or whose product id is not text", () => {
    expect(rejected([1])).toBe(true);
    expect(rejected([null])).toBe(true);
    expect(rejected([{ productId: 5, quantity: 1 }])).toBe(true);
  });

  test("never creates an order with a total of zero", () => {
    expect(rejected([])).toBe(true);
    expect(rejected(undefined)).toBe(true);
  });

  test("accepts a total of exactly the maximum charge and rejects one cent more", () => {
    const at = (price: number) => {
      const products = [
        { id: "p-max", name: "Max", description: "x", priceCentavos: price, image: "/products/max.svg" },
      ];
      return createOrder(newOrderId(), { products, find: (id) => products.find((p) => p.id === id) }, [
        { productId: "p-max", quantity: 1 },
      ]).ok;
    };
    expect(at(ORDER_LIMITS.maxTotalCentavos)).toBe(true);
    expect(at(ORDER_LIMITS.maxTotalCentavos + 1)).toBe(false);
  });
});

describe("changing an order", () => {
  test("increments the version on every change", () => {
    const order = created([{ productId: "p-taza", quantity: 1 }]);
    const changed = changeOrder(order, catalog, [{ productId: "p-taza", quantity: 3 }]);
    expect(changed.ok && changed.value.version).toBe(2);
    expect(changed.ok && changed.value.totalCentavos).toBe(45000);
  });

  test("keeps the version when the change leaves the order the same", () => {
    const order = created([{ productId: "p-taza", quantity: 1 }]);
    const same = changeOrder(order, catalog, [{ productId: "p-taza", quantity: 1 }]);
    expect(same.ok && same.value.version).toBe(1);
  });

  test("rejects a change that breaks the limits and keeps the order", () => {
    const order = created([{ productId: "p-taza", quantity: 1 }]);
    const result = changeOrder(order, catalog, [{ productId: "p-taza", quantity: 11 }]);
    expect(!result.ok && result.error.kind).toBe("invalid");
    expect(order.version).toBe(1);
  });

  test("cancelling increments the version and marks the order cancelled", () => {
    const order = created([{ productId: "p-taza", quantity: 1 }]);
    const v2 = changeOrder(order, catalog, [{ productId: "p-playera", quantity: 1 }]);
    if (!v2.ok) throw new Error("expected a change");
    const cancelled = cancelOrder(v2.value);
    expect(cancelled.ok && cancelled.value.version).toBe(3);
    expect(cancelled.ok && cancelled.value.cancelled).toBe(true);
  });

  test("a cancelled order no longer changes", () => {
    const order = created([{ productId: "p-taza", quantity: 1 }]);
    const cancelled = cancelOrder(order);
    if (!cancelled.ok) throw new Error("expected a cancellation");
    const change = changeOrder(cancelled.value, catalog, [{ productId: "p-taza", quantity: 2 }]);
    const again = cancelOrder(cancelled.value);
    expect(!change.ok && change.error.kind).toBe("conflict");
    expect(!again.ok && again.error.kind).toBe("conflict");
    expect(cancelled.value.version).toBe(2);
  });
});
