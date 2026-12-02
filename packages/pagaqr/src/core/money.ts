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

export type CentavosLiteralError = "not_a_decimal" | "sub_cent" | "negative" | "too_large";
export type CentavosResult<E extends string> =
  { readonly ok: true; readonly value: Centavos } | { readonly ok: false; readonly reason: E };

// The number grammar of JSON (RFC 8259 §6): no leading zeros, no bare dot, no
// leading plus, no hexadecimal, no NaN or Infinity.
const JSON_NUMBER = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/;

/**
 * Converts the literal of a JSON number (as it appears in the raw body) into
 * Centavos, only if it is exact to the cent. The literal is validated as text:
 * it never goes through a floating-point Number before the check.
 */
export function parseCentavosLiteral(literal: string): CentavosResult<CentavosLiteralError> {
  const match = JSON_NUMBER.exec(literal);
  if (match === null) return { ok: false, reason: "not_a_decimal" };
  const integerPart = match[2] ?? "0";
  const fraction = match[3] ?? "";
  const exponent = Number(match[4] ?? "0");
  // The literal is mantissa × 10^(exponent − fraction digits); cents shift it by two more.
  const digits = (integerPart + fraction).replace(/^0+/, "");
  if (digits === "") return { ok: true, value: centavosSinValidar(0) }; // zero, signed or not, at any exponent
  if (match[1] === "-") return { ok: false, reason: "negative" };
  const mantissa = BigInt(digits);
  const shift = exponent - fraction.length + 2;
  // Bound the exponent before raising 10 to it: an attacker controls it in the raw body.
  if (shift > MAX_SAFE_DIGITS) return { ok: false, reason: "too_large" };
  if (-shift > digits.length) return { ok: false, reason: "sub_cent" };
  let cents: bigint;
  if (shift >= 0) {
    cents = mantissa * 10n ** BigInt(shift);
  } else {
    const divisor = 10n ** BigInt(-shift);
    if (mantissa % divisor !== 0n) return { ok: false, reason: "sub_cent" };
    cents = mantissa / divisor;
  }
  if (cents > MAX_SAFE_CENTS) return { ok: false, reason: "too_large" };
  return { ok: true, value: centavosSinValidar(Number(cents)) };
}

export type CentavosIntegerError = "not_an_integer" | "negative" | "too_large";

/** Converts a total the store gives as a whole number of cents, rejecting anything inexact or unsafe. */
export function centavos(value: number): CentavosResult<CentavosIntegerError> {
  if (!Number.isInteger(value)) return { ok: false, reason: "not_an_integer" };
  if (value < 0) return { ok: false, reason: "negative" };
  if (!Number.isSafeInteger(value)) return { ok: false, reason: "too_large" };
  return { ok: true, value: centavosSinValidar(value + 0) }; // + 0 turns -0 into 0
}

const MAX_SAFE_CENTS = BigInt(Number.MAX_SAFE_INTEGER);
const MAX_SAFE_DIGITS = String(Number.MAX_SAFE_INTEGER).length;
