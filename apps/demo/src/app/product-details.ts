/**
 * What the shop shows about each product beyond its name and price. Display-only: the order
 * total never reads from here, only from the server catalog.
 */
export interface ProductDetails {
  /** Short line under the product name: origin for coffee, maker for goods. */
  readonly origin: string;
  readonly specs: readonly { readonly label: string; readonly value: string }[];
  /** Roast from 1 (light) to 4 (dark); absent for goods that are not coffee. */
  readonly roast?: 1 | 2 | 3 | 4;
  readonly notes: string;
  readonly characteristics: readonly { readonly label: string; readonly value: string }[];
}

export const ROAST_NAMES = ["", "Claro", "Medio", "Medio oscuro", "Oscuro"] as const;

export const productDetails: Readonly<Record<string, ProductDetails>> = {
  "cafe-chiapas": {
    origin: "Chiapas",
    specs: [
      { label: "Proceso", value: "Lavado" },
      { label: "Altitud", value: "1350–1600 m" },
    ],
    roast: 2,
    notes:
      "Cacao y nuez tostada al frente, panela al final. Acidez baja, cuerpo redondo; pide prensa o espresso.",
    characteristics: [
      { label: "Variedad", value: "Bourbon y caturra" },
      { label: "Puntaje SCA", value: "85.5" },
      { label: "Proceso", value: "Lavado" },
      { label: "Tueste", value: "Medio" },
    ],
  },
  "cafe-veracruz": {
    origin: "Veracruz",
    specs: [
      { label: "Proceso", value: "Honey" },
      { label: "Altitud", value: "1200–1400 m" },
    ],
    roast: 1,
    notes: "Mandarina y miel de abeja. Acidez brillante, cuerpo ligero y un final limpio que se queda poco.",
    characteristics: [
      { label: "Variedad", value: "Typica" },
      { label: "Puntaje SCA", value: "86" },
      { label: "Proceso", value: "Honey" },
      { label: "Tueste", value: "Claro" },
    ],
  },
  "cafe-oaxaca": {
    origin: "Oaxaca",
    specs: [
      { label: "Proceso", value: "Natural" },
      { label: "Altitud", value: "1500–1800 m" },
    ],
    roast: 4,
    notes: "Ciruela pasa y piloncillo. Acidez baja, cuerpo denso y dulce; aguanta bien la leche.",
    characteristics: [
      { label: "Variedad", value: "Pluma" },
      { label: "Puntaje SCA", value: "84.5" },
      { label: "Proceso", value: "Natural" },
      { label: "Tueste", value: "Oscuro" },
    ],
  },
  "taza-barro": {
    origin: "Atzompa",
    specs: [
      { label: "Material", value: "Barro bruñido" },
      { label: "Capacidad", value: "300 ml" },
    ],
    notes: "Hecha a mano en Santa María Atzompa. Guarda el calor y cada pieza sale un poco distinta.",
    characteristics: [
      { label: "Material", value: "Barro" },
      { label: "Capacidad", value: "300 ml" },
      { label: "Lavado", value: "A mano" },
    ],
  },
  "prueba-de-cobro": {
    origin: "Cobro real de un centavo",
    specs: [
      { label: "Uso", value: "Prueba de cobro" },
      { label: "Ambiente", value: "Productivo de pey" },
    ],
    notes:
      "Paga un centavo real con CoDi en el ambiente productivo de pey, con la cuenta de prueba que pey autorizó para la demo. Solo se ofrece mientras la tienda usa esa cuenta.",
    characteristics: [
      { label: "Uso", value: "Prueba de cobro" },
      { label: "Ambiente", value: "Productivo de pey" },
    ],
  },
  "prensa-francesa": {
    origin: "Tostador",
    specs: [
      { label: "Material", value: "Vidrio y acero" },
      { label: "Capacidad", value: "600 ml" },
    ],
    notes: "La que usamos todos los días. Cuatro cucharadas de molido grueso, cuatro minutos, y empujas.",
    characteristics: [
      { label: "Material", value: "Vidrio y acero" },
      { label: "Capacidad", value: "600 ml" },
      { label: "Rinde", value: "3 tazas" },
    ],
  },
};
