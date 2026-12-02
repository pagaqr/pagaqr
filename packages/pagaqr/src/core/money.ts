// Money is always an exact integer number of Mexican cents. The brand makes a
// raw number unassignable: a value only becomes Centavos through a constructor
// that states where its exactness comes from.

declare const centavosBrand: unique symbol;

export type Centavos = number & { readonly [centavosBrand]: "Centavos" };

/**
 * Brands a number that the caller already validated as an exact, safe integer
 * of cents (for example, a test fixture or an adapter that parsed the decimal
 * literal itself). It performs no validation of its own.
 */
export function centavosSinValidar(value: number): Centavos {
  return value as Centavos;
}
