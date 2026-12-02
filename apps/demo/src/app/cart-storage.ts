/**
 * The cart lives in the browser and keeps only product ids and quantities; prices always come
 * from the server. Anything in storage outside the store's limits is dropped on read, so the
 * cart never offers an order the server would reject for its shape.
 */
export interface CartLine {
  readonly productId: string;
  readonly quantity: number;
}

const KEY = "pagaqr-demo-cart";
/** Fired on window after every write, so the header count can follow the cart. */
export const CART_CHANGED = "pagaqr-demo-cart-changed";
// Mirrors the server limits; the server still validates every order.
export const MAX_QUANTITY = 10;
export const MAX_LINES = 20;

function toLine(value: unknown): CartLine | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { productId, quantity } = value as Record<string, unknown>;
  if (typeof productId !== "string" || typeof quantity !== "number") return undefined;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) return undefined;
  return { productId, quantity };
}

export function readCart(): CartLine[] {
  let value: unknown;
  try {
    value = JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  const lines: CartLine[] = [];
  for (const item of value as unknown[]) {
    const line = toLine(item);
    if (line && !lines.some((l) => l.productId === line.productId)) lines.push(line);
    if (lines.length === MAX_LINES) break;
  }
  return lines;
}

export function writeCart(lines: readonly CartLine[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(lines));
    window.dispatchEvent(new Event(CART_CHANGED));
  } catch {
    // Storage may be unavailable (private mode or full); the cart simply does not persist.
  }
}

export function addToCart(productId: string): void {
  const lines = readCart();
  const line = lines.find((l) => l.productId === productId);
  if (line) {
    writeCart(
      lines.map((l) =>
        l.productId === productId ? { productId, quantity: Math.min(l.quantity + 1, MAX_QUANTITY) } : l,
      ),
    );
  } else if (lines.length < MAX_LINES) {
    writeCart([...lines, { productId, quantity: 1 }]);
  }
}

/** Total pieces in the cart, for the header count. */
export function cartCount(): number {
  return readCart().reduce((sum, line) => sum + line.quantity, 0);
}
