import { loadCatalog, type Catalog } from "../../src/store/catalog.js";

/** Two products with known prices, so the expected totals in the tests are exact. */
export const fixtureCatalog = (): Catalog =>
  loadCatalog([
    {
      id: "p-taza",
      name: "Taza",
      description: "Taza de cerámica",
      priceCentavos: 15000,
      image: "/products/taza.svg",
    },
    {
      id: "p-playera",
      name: "Playera",
      description: "Playera de algodón",
      priceCentavos: 29950,
      image: "/products/playera.svg",
    },
  ]);
