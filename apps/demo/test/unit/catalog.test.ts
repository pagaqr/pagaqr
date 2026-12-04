import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { describe, expect, test, vi } from "vitest";
import { productDetails } from "../../src/app/product-details.js";
import { catalog, catalogFor, loadCatalog, TEST_CHARGE_PRODUCT } from "../../src/store/catalog.js";
import { formatMXN } from "../../src/store/money.js";

const demoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const product = { id: "p-x", name: "X", description: "x", priceCentavos: 100, image: "/products/x.svg" };

describe("catalog", () => {
  test("serves every product with a unique id, a name, an integer price above zero and a local image", () => {
    const ids = new Set<string>();
    expect(catalog.products.length).toBeGreaterThan(0);
    for (const p of catalog.products) {
      expect(ids.has(p.id)).toBe(false);
      ids.add(p.id);
      expect(p.name.length).toBeGreaterThan(0);
      expect(Number.isSafeInteger(p.priceCentavos) && p.priceCentavos > 0).toBe(true);
      expect(p.image).toMatch(/^\/products\/[a-z0-9-]+\.(svg|png|jpg|webp)$/);
      expect(readdirSync(join(demoRoot, "public", "products"))).toContain(p.image.slice("/products/".length));
    }
  });

  test("refuses to load a product whose price is not a positive integer of cents", () => {
    expect(() => loadCatalog([{ ...product, priceCentavos: 150.5 }])).toThrow();
    expect(() => loadCatalog([{ ...product, priceCentavos: 0 }])).toThrow();
    expect(() => loadCatalog([{ ...product, priceCentavos: -100 }])).toThrow();
  });

  test("refuses to load two products with the same id", () => {
    expect(() => loadCatalog([product, { ...product }])).toThrow();
  });

  test("refuses an image that is not local", () => {
    expect(() => loadCatalog([{ ...product, image: "https://example.com/x.png" }])).toThrow();
  });

  test("finds a product by id and returns undefined for an unknown one", () => {
    const loaded = loadCatalog([product]);
    expect(loaded.find("p-x")?.priceCentavos).toBe(100);
    expect(loaded.find("p-nope")).toBeUndefined();
  });

  test("adds the one-cent test charge product only in test mode", () => {
    const testing = catalogFor("test");
    expect(testing.find(TEST_CHARGE_PRODUCT.id)?.priceCentavos).toBe(1);
    expect(productDetails[TEST_CHARGE_PRODUCT.id]).toBeDefined();
    for (const environment of ["production", "preview", "", undefined]) {
      const store = catalogFor(environment);
      expect(store.find(TEST_CHARGE_PRODUCT.id)).toBeUndefined();
      expect(store.products.every((p) => p.priceCentavos >= 100)).toBe(true);
      expect(testing.products.length).toBe(store.products.length + 1);
    }
  });

  test("loads the one-cent product from the actual test catalog environment", async () => {
    try {
      for (const mode of ["test", "production", undefined]) {
        vi.stubEnv("PAGAQR_ENVIRONMENT", mode);
        vi.resetModules();
        const { catalog: mounted } = await import("../../src/store/catalog.js");
        const price = mounted.find("prueba-de-cobro")?.priceCentavos;
        expect(price, mode).toBe(mode === "test" ? 1 : undefined);
      }
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  test("keeps the catalog module free of client markers", () => {
    const source = readFileSync(join(demoRoot, "src", "store", "catalog.ts"), "utf8");
    expect(source).not.toMatch(/["']use client["']/);
  });
});

describe("formatMXN", () => {
  test("formats amounts as Mexican pesos", () => {
    expect(formatMXN(15000)).toBe("$150.00");
    expect(formatMXN(123456789)).toBe("$1,234,567.89");
    expect(formatMXN(1)).toBe("$0.01");
    expect(formatMXN(0)).toBe("$0.00");
    expect(formatMXN(123450)).toBe("$1,234.50");
  });

  test("formats every amount without floating point", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100_000_000 }), (c) => {
        const cents = BigInt(c);
        const pesos = new Intl.NumberFormat("en-US").format(cents / 100n);
        const remainder = String(cents % 100n).padStart(2, "0");
        expect(formatMXN(c)).toBe("$" + pesos + "." + remainder);
      }),
      { numRuns: 2000 },
    );
  });

  test("refuses an amount that is not a non-negative integer", () => {
    expect(() => formatMXN(1.5)).toThrow();
    expect(() => formatMXN(-1)).toThrow();
  });
});
