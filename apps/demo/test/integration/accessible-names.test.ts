import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { AddToCart } from "../../src/app/add-to-cart";
import { CartLines } from "../../src/app/carrito/cart-lines";

describe("cart controls", () => {
  test("names every cart control for assistive technology", () => {
    const product = { id: "taza-barro", name: "Taza de barro", priceCentavos: 8500 };
    const lines = renderToStaticMarkup(
      createElement(CartLines, {
        rows: [{ productId: product.id, quantity: 2, product }],
        onQuantity: () => undefined,
        onRemove: () => undefined,
      }),
    );
    expect(lines).toMatch(/<input[^>]*aria-label="Cantidad de Taza de barro"/);
    expect(lines).toMatch(/<button[^>]*aria-label="Quitar Taza de barro"/);
    const add = renderToStaticMarkup(createElement(AddToCart, { productId: product.id, name: product.name }));
    expect(add).toMatch(/<button[^>]*aria-label="Agregar Taza de barro al carrito"/);
  });
});
