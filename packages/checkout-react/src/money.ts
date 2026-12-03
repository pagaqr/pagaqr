/** Formats whole centavos as Mexican pesos, `$1,234.50`, with integer arithmetic only. */
export function formatCentavos(centavos: number): string {
  const pesos = Math.trunc(centavos / 100);
  const cents = String(centavos % 100).padStart(2, "0");
  return `$${String(pesos).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}

export function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
