/** Formats a whole number of cents as Mexican pesos ("$1,234.50") using integer math only. */
export function formatMXN(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new RangeError(`invalid amount in cents: ${cents}`);
  const pesos = String(Math.trunc(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `$${pesos}.${String(cents % 100).padStart(2, "0")}`;
}
