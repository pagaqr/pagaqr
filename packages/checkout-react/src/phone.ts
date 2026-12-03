/**
 * A Mexican mobile number as the charge route takes it: ten digits. Spaces and ASCII hyphens
 * are dropped; anything else, a country code included, makes the number invalid.
 */
export function normalizePhone(typed: string): string | undefined {
  const digits = typed.replace(/[ -]/g, "");
  return /^\d{10}$/.test(digits) ? digits : undefined;
}
