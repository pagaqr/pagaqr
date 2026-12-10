import { describe, expect, test } from "vitest";
import { ORDER_TERMS_VERSION } from "../../src/order-terms";
import { storeTerms } from "../../src/store/store-terms";

const DEMO = "Esta tienda es una demostración. Los productos no se envían.";
const DELIVERY = "Entrega en persona el mismo día en el campus.";

describe("the delivery terms of the store", () => {
  test("never claims a production store is a demonstration", () => {
    for (const value of [undefined, "", "   "])
      expect(storeTerms({ PAGAQR_ENVIRONMENT: "production", PAGAQR_DELIVERY_TERMS: value })).toBeUndefined();
    for (const environment of ["test", undefined])
      expect(storeTerms({ PAGAQR_ENVIRONMENT: environment })).toEqual({
        delivery: DEMO,
        version: ORDER_TERMS_VERSION,
      });
  });

  test("takes the merchant's own terms and gives each text its own version", () => {
    const read = (delivery: string) =>
      storeTerms({ PAGAQR_ENVIRONMENT: "production", PAGAQR_DELIVERY_TERMS: delivery });
    const terms = read(`  ${DELIVERY}  `);
    expect(terms?.delivery).toBe(DELIVERY);
    expect(terms?.version).toMatch(/^2026-12-04\.[0-9a-f]{12}$/);
    expect(read(DELIVERY)?.version).toBe(terms?.version);
    expect(read(DELIVERY + " Sin cambios.")?.version).not.toBe(terms?.version);
  });

  test("refuses terms longer than 500 characters instead of showing others", () => {
    const read = (length: number) =>
      storeTerms({ PAGAQR_ENVIRONMENT: "test", PAGAQR_DELIVERY_TERMS: "a".repeat(length) });
    expect(read(500)?.delivery).toHaveLength(500);
    expect(read(501)).toBeUndefined();
  });
});
