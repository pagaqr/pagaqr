export interface Product {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** Price in whole cents; the server is the only source of prices. */
  readonly priceCentavos: number;
  /** Local path under /public/products. */
  readonly image: string;
}

export interface Catalog {
  readonly products: readonly Product[];
  find(id: string): Product | undefined;
}

const LOCAL_IMAGE = /^\/products\/[a-z0-9-]+\.(svg|png|jpg|webp)$/;

/** Validates the products and indexes them by id; throws on any invalid entry. */
export function loadCatalog(products: readonly Product[]): Catalog {
  const byId = new Map<string, Product>();
  for (const product of products) {
    if (!Number.isSafeInteger(product.priceCentavos) || product.priceCentavos <= 0)
      throw new Error(`invalid price for ${product.id}`);
    if (!LOCAL_IMAGE.test(product.image)) throw new Error(`image must be local for ${product.id}`);
    if (byId.has(product.id)) throw new Error(`duplicate product id ${product.id}`);
    byId.set(product.id, Object.freeze({ ...product }));
  }
  const frozen = Object.freeze([...byId.values()]);
  return { products: frozen, find: (id) => byId.get(id) };
}

/**
 * One cent, to prove a real charge end to end. pey's shared test account does not refund payments,
 * so this product exists only when the store runs against the test account.
 */
export const TEST_CHARGE_PRODUCT: Product = Object.freeze({
  id: "prueba-de-cobro",
  name: "Prueba de cobro",
  description: "Un centavo real con CoDi, de punta a punta. Solo se ofrece con la cuenta de prueba de pey.",
  priceCentavos: 1,
  image: "/products/taza-barro.svg",
});

/** The store catalog for an environment; only "test" adds the one-cent product. */
export function catalogFor(environment: string | undefined): Catalog {
  return loadCatalog(environment === "test" ? [...STORE_PRODUCTS, TEST_CHARGE_PRODUCT] : STORE_PRODUCTS);
}

const STORE_PRODUCTS: readonly Product[] = [
  {
    id: "cafe-chiapas",
    name: "Chiapas · Jaltenango",
    description: "Bourbon y caturra, lavado. Cacao, nuez tostada y panela. 250 g en grano.",
    priceCentavos: 18500,
    image: "/products/cafe-chiapas.svg",
  },
  {
    id: "cafe-veracruz",
    name: "Veracruz · Coatepec",
    description: "Typica, honey. Mandarina, miel de abeja y un final limpio. 250 g en grano.",
    priceCentavos: 17500,
    image: "/products/cafe-veracruz.svg",
  },
  {
    id: "cafe-oaxaca",
    name: "Oaxaca · Pluma Hidalgo",
    description:
      "Pluma, natural. Ciruela pasa y piloncillo; aguanta bien la leche. 250 g molido para prensa.",
    priceCentavos: 19900,
    image: "/products/cafe-oaxaca.svg",
  },
  {
    id: "taza-barro",
    name: "Taza de barro",
    description: "Barro bruñido de Atzompa, 300 ml. Cada pieza sale un poco distinta.",
    priceCentavos: 8500,
    image: "/products/taza-barro.svg",
  },
  {
    id: "prensa-francesa",
    name: "Prensa francesa",
    description: "Vidrio y acero, 600 ml. Rinde tres tazas; la usamos todos los días en el tostador.",
    priceCentavos: 45000,
    image: "/products/prensa-francesa.svg",
  },
];

export const catalog: Catalog = catalogFor(process.env["PAGAQR_ENVIRONMENT"]);
