import { describe, expect, test } from "vitest";
import { submitOrder } from "../../src/app/carrito/submit-order.js";

const lines = [{ productId: "a", quantity: 2 }];
const answer = (status: number, body: unknown = {}) =>
  (() => Promise.resolve(new Response(JSON.stringify(body), { status }))) as unknown as typeof fetch;

describe("sending the cart", () => {
  test("returns the id of the new order", async () => {
    expect(await submitOrder(answer(201, { id: "abc" }), lines)).toEqual({ ok: true, orderId: "abc" });
  });

  test("sends only the product and the quantity", async () => {
    let sent: unknown;
    const capture = ((_url: string, init: RequestInit) => {
      sent = JSON.parse(init.body as string);
      return Promise.resolve(new Response(JSON.stringify({ id: "x" }), { status: 201 }));
    }) as unknown as typeof fetch;
    await submitOrder(capture, [{ productId: "a", quantity: 2, price: 1 } as never]);
    expect(sent).toEqual({ items: [{ productId: "a", quantity: 2 }] });
  });

  test("asks to review the quantities when the store rejects the cart", async () => {
    const result = await submitOrder(answer(400), lines);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toMatch(/Revisa las cantidades/);
  });

  test("reports a network failure instead of hanging", async () => {
    const offline = (() => Promise.reject(new TypeError("Failed to fetch"))) as unknown as typeof fetch;
    for (const fetchFn of [offline, answer(500)]) {
      const result = await submitOrder(fetchFn, lines);
      expect(result.ok).toBe(false);
      expect(!result.ok && result.message).toMatch(/Inténtalo de nuevo/);
    }
  });
});
