import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import ProductPage, { generateStaticParams } from "../../src/app/producto/[productId]/page";
import { catalog } from "../../src/store/catalog";
import { formatMXN } from "../../src/store/money";

const render = async (productId: string) =>
  renderToStaticMarkup(await ProductPage({ params: Promise.resolve({ productId }) }));

const notFoundOf = async (productId: string) => {
  try {
    await ProductPage({ params: Promise.resolve({ productId }) });
  } catch (error) {
    return (error as { digest?: string }).digest;
  }
  return "rendered";
};

describe("product page", () => {
  test("shows the catalog price and lets the buyer add the product", async () => {
    const html = await render("cafe-oaxaca");
    expect(html).toContain("Oaxaca");
    expect(html).toContain("$199.00");
    expect(html).toMatch(/<button[^>]*aria-label="Agregar Oaxaca · Pluma Hidalgo al carrito"/);
  });

  test("answers not found for an unknown product", async () => {
    expect(await notFoundOf("cafe-marte")).toMatch(/404/);
    expect(await notFoundOf("../etc")).toMatch(/404/);
  });

  test("takes every price from the server catalog", async () => {
    for (const product of catalog.products)
      expect(await render(product.id)).toContain(formatMXN(product.priceCentavos));
    const details = readFileSync(join(import.meta.dirname, "../../src/app/product-details.ts"), "utf8");
    expect(details).not.toMatch(/\b\w*(price|centavos)\w*\s*:|\$\s?\d/i);
  });

  test("builds one page per catalog product", () => {
    expect(generateStaticParams().map((p) => p.productId)).toEqual(catalog.products.map((p) => p.id));
  });

  test("links every catalog sheet to its product page", () => {
    const home = readFileSync(join(import.meta.dirname, "../../src/app/page.tsx"), "utf8");
    expect(home).toMatch(/href=\{`\/producto\/\$\{product\.id\}`\}/);
  });
});
