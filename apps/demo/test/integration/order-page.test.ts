import { PagaqrCheckout } from "@pagaqr/checkout-react";
import { createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import OrderPage from "../../src/app/pedido/[orderId]/page";
import PrivacyPage from "../../src/app/privacidad/page";
import * as privacyNotice from "../../src/pagaqr/privacy-notice";
import { buyerSessionHash, newBuyerSession } from "../../src/store/buyer-session";
import { orderRepository, orderService } from "../../src/store/instance";
import { storeTerms } from "../../src/store/store-terms";

const MERCHANT_NAME = "Café Origen S.A. de C.V.";

/** Every element in a server-rendered tree, without rendering client components. */
function elements(node: ReactNode): { type: unknown; props: Record<string, unknown> }[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  return [{ type: node.type, props: node.props }, ...elements(node.props["children"] as ReactNode)];
}

// The page reads the buyer session through next/headers; each test is the buyer who created its orders.
let session = newBuyerSession();
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => ({ value: session }) }),
}));
beforeEach(() => {
  session = newBuyerSession();
  vi.stubEnv("PAGAQR_MERCHANT_NAME", MERCHANT_NAME);
});
afterEach(() => {
  vi.unstubAllEnvs();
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
  test("shows the lines and the total with the checkout in its slot", async () => {
    const html = await render(await newOrder());
    expect(html).toContain("Taza de barro");
    expect(html).toContain("$170.00");
    expect(html).toContain("$355.00");
    expect(html).toMatch(/<div[^>]*data-slot="checkout"[^>]*>\s*<section[^>]*class="pagaqr-checkout"/);
    expect(html).toContain("Pagarás a:");
  });

  test("displays the test account notice only in the test environment", async () => {
    const id = await newOrder();
    vi.stubEnv("PAGAQR_ENVIRONMENT", "test");
    const notice = "Es un cobro real. Tu banco mostrará como titular a la cuenta de prueba de pey.";
    const html = await render(id);
    const recipient = html.match(/<dt>Pagarás a:<\/dt>(.*?)<\/div>/)?.[1];
    expect(recipient).toContain(notice);
    for (const environment of ["production", undefined]) {
      vi.stubEnv("PAGAQR_ENVIRONMENT", environment);
      expect(await render(id)).not.toContain(notice);
    }
  });

  test("makes the recorded privacy notice available before choosing a payment channel", async () => {
    const id = await newOrder();
    using recordNotice = vi.spyOn(orderRepository, "recordPrivacyNotice");
    const html = await render(id);
    expect(recordNotice).toHaveBeenNthCalledWith(1, id, "2026-12-04.1", expect.any(Date));
    expect(html).toContain('data-privacy-notice-version="2026-12-04.1"');
    expect(html).toContain('<a href="/privacidad">Aviso de privacidad integral</a>');
    expect(html).not.toContain('type="tel"');
  });

  test("identifies the project and the private rights channel in the demo privacy notices", async () => {
    const html = await render(await newOrder());
    const summary = html.match(/data-privacy-notice-version="[^"]+">([^<]+)/)?.[1];
    const provider = "El proyecto PagaQR es responsable de estos datos.";
    const demonstration = "Esta tienda de demostración no tiene operación comercial.";
    expect(summary).toContain(provider);
    expect(summary).toContain(demonstration);
    expect(summary).toContain("pagarqr@gmail.com");
    const full = renderToStaticMarkup(createElement(PrivacyPage));
    expect(full).toContain(provider);
    expect(full).toContain(demonstration);
    expect(full).toContain('<a href="mailto:pagarqr@gmail.com">pagarqr@gmail.com</a>');
  });

  test("passes the checkout the order as the server read it", async () => {
    const id = await newOrder();
    const changed = await orderService.change(id, [{ productId: "cafe-oaxaca", quantity: 3 }]);
    if (!changed.ok) throw new Error("expected the order to change");
    const tree = await OrderPage({ params: Promise.resolve({ orderId: id }) });
    const slot = elements(tree).find((element) => element.props["data-slot"] === "checkout");
    const checkout = elements(slot?.props["children"] as ReactNode).find((e) => e.type === PagaqrCheckout);
    const stored = await orderRepository.get(id);
    expect(checkout?.props).toEqual({
      orderId: id,
      orderVersion: stored?.version,
      totalCentavos: stored?.totalCentavos,
      merchantName: MERCHANT_NAME,
      phonePrivacyNotice: {
        href: "/privacidad",
        summary:
          "El proyecto PagaQR es responsable de estos datos. " +
          "Esta tienda de demostración no tiene operación comercial. " +
          "Usamos el celular para enviarte este cobro por CoDi. Puedes pagar con QR sin proporcionarlo. " +
          "Para ejercer tus derechos, escribe a pagarqr@gmail.com. " +
          "Aviso actualizado: ahora te pedimos autorización al elegir celular.",
        version: "2026-12-04.1",
        requireConsent: true,
      },
    });
    expect(stored?.version).toBe(2);
    expect(JSON.parse(JSON.stringify(checkout?.props))).toEqual(checkout?.props);
  });

  test("leaves the payment state to the checkout alone", async () => {
    const html = await render(await newOrder());
    expect(html).not.toContain("Pago pendiente");
  });

  test("mounts no checkout while the store has no merchant name to show", async () => {
    vi.stubEnv("PAGAQR_MERCHANT_NAME", "");
    const html = await render(await newOrder());
    expect(html).toContain("El pago en línea no está disponible por ahora.");
    expect(html).not.toContain("pagaqr-checkout");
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
      createElement(Cart, {
        products: [{ id: "taza-barro", name: "Taza de barro", priceCentavos: 8500 }],
        terms: storeTerms(),
      }),
    );
    expect(html).toContain("Tu carrito está vacío");
  });
});

test("shows the demonstration terms and order support before requesting payment", async () => {
  const id = await newOrder();
  const html = await render(id);
  const terms = html.indexOf('id="condiciones-del-pedido"');
  const checkout = html.indexOf('data-slot="checkout"');
  expect(terms).toBeGreaterThan(0);
  expect(checkout).toBeGreaterThan(terms);
  expect(html.slice(0, checkout).match(/<details[^>]*>/g)).toEqual(
    Array(3).fill('<details class="order-more">'),
  );

  const shown = html.slice(terms, checkout);
  expect(shown).toContain("Esta tienda es una demostración. Los productos no se envían.");
  expect(shown).toContain("El cobro por CoDi sí mueve dinero. La tienda no agrega cargos al total.");
  expect(shown).toContain('href="mailto:pagarqr@gmail.com?subject=Aclaraci%C3%B3n%20de%20pedido"');
  expect(shown).toContain("Registrar una aclaración");
  expect(shown).not.toContain(id);
  expect(html.slice(0, checkout)).toContain("$355.00");
  expect(html).not.toMatch(/<input[^>]+type="checkbox"[^>]+checked/);
});

test("announces the revised notice and describes the previous version before phone authorization", async () => {
  const html = await render(await newOrder());
  const notice = renderToStaticMarkup(createElement(PrivacyPage));
  expect(html).toContain('data-privacy-notice-version="2026-12-04.1"');
  expect(html).toContain("Aviso actualizado: ahora te pedimos autorización al elegir celular.");
  expect(notice).toContain("La versión anterior informaba el uso del celular para el cobro.");
  expect(notice).toContain("La versión vigente pide una autorización separada para ese uso.");
});

test("offers the payment summary with its own notice and an unchecked choice", async () => {
  const id = await newOrder();
  using recordNotice = vi.spyOn(orderRepository, "recordPrivacyNotice");
  const html = await render(id);
  expect(recordNotice).toHaveBeenNthCalledWith(2, id, "resumen-de-pago.1", expect.any(Date));
  expect(html).toContain('data-payment-summary-notice-version="resumen-de-pago.1"');
  expect(html.indexOf('id="resumen-de-pago"')).toBeLessThan(html.indexOf('data-slot="checkout"'));
  expect(html).toContain('type="checkbox"');
  expect(html).not.toMatch(/<input[^>]+type="checkbox"[^>]+checked/);
});

describe("the page of a real merchant", () => {
  const DELIVERY = "Entrega en persona el mismo día en el campus.";

  test("shows the merchant's delivery terms and sends clarifications to the merchant", async () => {
    const id = await newOrder();
    vi.stubEnv("PAGAQR_ENVIRONMENT", "production");
    vi.stubEnv("PAGAQR_DELIVERY_TERMS", DELIVERY);
    using notice = vi.spyOn(privacyNotice, "getPrivacyNotice");
    const demo = privacyNotice.getPrivacyNotice();
    if (!demo) throw new Error("expected the demo notice");
    notice.mockReturnValue({ ...demo, contact: "ventas@comercio.example" });
    const html = await render(id);
    expect(html).toContain(DELIVERY);
    expect(html).not.toContain("Esta tienda es una demostración");
    expect(html).toContain('href="mailto:ventas@comercio.example?subject=Aclaraci%C3%B3n%20de%20pedido"');
    expect(html).not.toContain("mailto:pagarqr@gmail.com");
    expect(html).toContain("pagaqr-checkout");
  });

  test("offers no payment while a production store has no delivery terms", async () => {
    const id = await newOrder();
    vi.stubEnv("PAGAQR_ENVIRONMENT", "production");
    const html = await render(id);
    expect(html).toContain("El pago en línea no está disponible por ahora.");
    expect(html).not.toContain("pagaqr-checkout");
    expect(html).not.toContain("Esta tienda es una demostración");
  });

  test("keeps showing the terms each buyer accepted after the merchant changes them", async () => {
    vi.stubEnv("PAGAQR_ENVIRONMENT", "production");
    vi.stubEnv("PAGAQR_DELIVERY_TERMS", DELIVERY);
    const terms = storeTerms();
    if (!terms) throw new Error("expected terms");
    const created = await orderService.create(
      [{ productId: "taza-barro", quantity: 1 }],
      buyerSessionHash(session),
      { termsVersion: terms.version, totalCentavos: 8500 },
    );
    if (!created.ok) throw new Error("expected an order");
    expect(created.value.acceptance?.deliveryTerms).toBe(DELIVERY);
    vi.stubEnv("PAGAQR_DELIVERY_TERMS", "Envío en cinco días.");
    const html = await render(created.value.id);
    expect(html).toContain(DELIVERY);
    expect(html).not.toContain("Envío en cinco días.");
  });
});

describe("the cart terms", () => {
  const cart = async () => {
    const { default: CartPage } = await import("../../src/app/carrito/page");
    return elements(CartPage()).find((element) => "products" in element.props)?.props["terms"];
  };

  test("hands the cart the same terms the server will accept", async () => {
    expect(await cart()).toEqual(storeTerms());
    vi.stubEnv("PAGAQR_ENVIRONMENT", "production");
    expect(await cart()).toBeUndefined();
    vi.stubEnv("PAGAQR_DELIVERY_TERMS", "Entrega en persona.");
    expect(await cart()).toEqual(storeTerms());
  });
});
