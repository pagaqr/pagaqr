import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ORDER_TERMS_VERSION } from "../../src/order-terms";

/** Renders the home page with the catalog of one environment. */
async function home(environment: string | undefined) {
  vi.stubEnv("PAGAQR_ENVIRONMENT", environment);
  vi.resetModules();
  const { default: CatalogPage } = await import("../../src/app/page");
  return renderToStaticMarkup(createElement(CatalogPage));
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("one-cent charge on the home page", () => {
  test("offers the real one-cent charge before the catalog, with the total the buyer accepts", async () => {
    const html = await home("test");
    const button = html.indexOf("Paga $0.01 real con CoDi");
    expect(button).toBeGreaterThan(-1);
    expect(button).toBeLessThan(html.indexOf("Elige tu café"));
    expect(html).toContain("aceptas un total de $0.01 MXN");
  });

  test("never offers it outside the test account", async () => {
    for (const environment of ["production", "preview", "", undefined]) {
      const html = await home(environment);
      expect(html).toContain("Elige tu café");
      expect(html, String(environment)).not.toContain("real con CoDi");
      expect(html, String(environment)).not.toContain("$0.01");
    }
  });

  test("orders exactly one unit at the displayed price under the current terms", async () => {
    const { orderTestCharge } = await import("../../src/app/test-charge");
    let sent: unknown;
    const store = ((_url: string, init: RequestInit) => {
      sent = JSON.parse(init.body as string);
      return Promise.resolve(new Response(JSON.stringify({ id: "abc" }), { status: 201 }));
    }) as unknown as typeof fetch;
    const result = await orderTestCharge(
      store,
      { id: "prueba-de-cobro", priceCentavos: 1 },
      { delivery: "Entrega en persona.", version: ORDER_TERMS_VERSION },
    );
    expect(result).toEqual({ ok: true, orderId: "abc" });
    expect(sent).toEqual({
      items: [{ productId: "prueba-de-cobro", quantity: 1 }],
      acceptedOffer: { totalCentavos: 1, termsVersion: ORDER_TERMS_VERSION },
    });
  });
});
