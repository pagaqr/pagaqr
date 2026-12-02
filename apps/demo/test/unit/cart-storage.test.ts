import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { addToCart, cartCount, readCart, writeCart } from "../../src/app/cart-storage.js";

const KEY = "pagaqr-demo-cart";
let stored: Map<string, string>;
let failWrites = false;

beforeEach(() => {
  stored = new Map();
  failWrites = false;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (failWrites) throw new Error("QuotaExceededError");
        stored.set(key, value);
      },
    },
  });
});
afterEach(() => {
  Reflect.deleteProperty(globalThis, "localStorage");
});

const seed = (value: unknown) => stored.set(KEY, typeof value === "string" ? value : JSON.stringify(value));

describe("browser cart", () => {
  test("keeps only the product and the quantity of each line", () => {
    seed([{ productId: "a", quantity: 2, price: 1 }]);
    expect(readCart()).toEqual([{ productId: "a", quantity: 2 }]);
  });

  test("drops malformed storage and invalid lines", () => {
    seed("{not json");
    expect(readCart()).toEqual([]);
    seed({ productId: "a", quantity: 1 });
    expect(readCart()).toEqual([]);
    seed([0, 1.5, "2"].map((quantity) => ({ productId: "a", quantity })));
    expect(readCart()).toEqual([]);
  });

  test("discards cart lines outside the store limits", () => {
    seed([
      { productId: "a", quantity: 11 },
      { productId: "b", quantity: 99 },
      { productId: "c", quantity: 10 },
    ]);
    expect(readCart()).toEqual([{ productId: "c", quantity: 10 }]);
  });

  test("keeps only the first line of a repeated product and at most 20 lines", () => {
    seed([
      { productId: "a", quantity: 1 },
      { productId: "a", quantity: 5 },
    ]);
    expect(readCart()).toEqual([{ productId: "a", quantity: 1 }]);
    seed(Array.from({ length: 21 }, (_, i) => ({ productId: `p-${i}`, quantity: 1 })));
    expect(readCart()).toHaveLength(20);
  });

  test("never adds past 10 of a product", () => {
    seed([{ productId: "a", quantity: 10 }]);
    addToCart("a");
    expect(readCart()).toEqual([{ productId: "a", quantity: 10 }]);
  });

  test("does not throw when storage refuses the write", () => {
    failWrites = true;
    expect(() => writeCart([{ productId: "a", quantity: 1 }])).not.toThrow();
  });

  test("counts every piece in the cart for the header", () => {
    expect(cartCount()).toBe(0);
    seed([
      { productId: "a", quantity: 2 },
      { productId: "b", quantity: 3 },
      { productId: "c", quantity: 99 },
    ]);
    expect(cartCount()).toBe(5);
  });
});
