import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";
import OrderPage from "../../src/app/pedido/[orderId]/page";
import { buyerSessionHash, newBuyerSession } from "../../src/store/buyer-session";
import { orderService } from "../../src/store/instance";

// The page reads the buyer session through next/headers; each test is the buyer who created its orders.
let session = newBuyerSession();
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => ({ value: session }) }),
}));
beforeEach(() => {
  session = newBuyerSession();
});

const render = async (orderId: string) =>
  renderToStaticMarkup(await OrderPage({ params: Promise.resolve({ orderId }) }));

const notFoundOf = async (orderId: string) => {
  try {
    await OrderPage({ params: Promise.resolve({ orderId }) });
  } catch (error) {
    return (error as { digest?: string }).digest;
  }
  return "rendered";
};

const newOrder = async () => {
  const created = await orderService.create(
    [
      { productId: "taza-barro", quantity: 2 },
      { productId: "cafe-chiapas", quantity: 1 },
    ],
    buyerSessionHash(session),
  );
  if (!created.ok) throw new Error("expected an order");
  return created.value.id;
};

describe("order page", () => {
  test("shows the lines, the total and the pending payment with the checkout slot", async () => {
    const html = await render(await newOrder());
    expect(html).toContain("Taza de barro");
    expect(html).toContain("$170.00");
    expect(html).toContain("$355.00");
    expect(html).toContain("Pago pendiente");
    expect(html).toMatch(/<div[^>]*data-slot="checkout"[^>]*><\/div>/);
  });

  test("shows a cancelled order without the checkout slot", async () => {
    const id = await newOrder();
    await orderService.cancel(id);
    const html = await render(id);
    expect(html).toContain("Cancelado");
    expect(html).not.toContain('data-slot="checkout"');
  });

  test("answers the same not found for unknown and malformed orders", async () => {
    const unknown = await notFoundOf("AAAAAAAAAAAAAAAAAAAAAA");
    expect(unknown).toMatch(/404/);
    expect(await notFoundOf("../etc")).toBe(unknown);
  });

  test("shows an empty cart before the browser storage is read", async () => {
    const { Cart } = await import("../../src/app/carrito/cart");
    const html = renderToStaticMarkup(
      createElement(Cart, { products: [{ id: "taza-barro", name: "Taza de barro", priceCentavos: 8500 }] }),
    );
    expect(html).toContain("Tu carrito está vacío");
  });
});
