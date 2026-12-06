// The store's own orders: a catalog with server prices, and orders tied to the buyer's session. Each engine keeps them
// next to the SDK's data (`src/engines/`); what an order is does not depend on the engine.
import { createHash, randomBytes } from "node:crypto";
import { centavos, type OrderId, type OrderSnapshot } from "pagaqr";

/** Prices live on the server: the buyer sends products and quantities, never amounts. */
const CATALOG: Readonly<Record<string, number>> = {
  "taza-barro": 8500,
  "cafe-veracruz": 18000,
};

interface OrderLine {
  readonly productId: string;
  readonly quantity: number;
}

/** The total of a well-formed cart in centavos, or undefined for anything the catalog does not sell. */
export function priceCart(input: unknown): number | undefined {
  if (typeof input !== "object" || input === null) return undefined;
  const items = (input as { items?: unknown }).items;
  if (!Array.isArray(items) || items.length === 0 || items.length > 20) return undefined;
  let total = 0;
  for (const item of items as unknown[]) {
    const { productId, quantity } = (item ?? {}) as Partial<OrderLine>;
    const price = typeof productId === "string" ? CATALOG[productId] : undefined;
    if (price === undefined || quantity === undefined || !Number.isInteger(quantity)) return undefined;
    if (quantity < 1 || quantity > 10) return undefined;
    total += price * quantity;
  }
  return total;
}

/** The session is kept only as a hash: a leaked table does not open anybody's order. */
export const hashSession = (session: string) => createHash("sha256").update(session).digest("hex");

/** A new order's id and the buyer's session secret. */
export const newOrderKeys = () => ({
  id: randomBytes(16).toString("base64url"),
  session: randomBytes(32).toString("base64url"),
});

/** The snapshot the SDK charges against: version 1, never cancelled in this example. */
export function snapshotOf(id: OrderId, total: unknown): OrderSnapshot | undefined {
  const amount = centavos(Number(total));
  return amount.ok ? { orderId: id, version: 1, total: amount.value, cancelled: false } : undefined;
}

/** What the store needs from its engine for its orders. */
export interface Orders {
  create(total: number): Promise<{ id: string; session: string }>;
  /** True only when the order exists and belongs to this session. */
  ownedBy(id: string, session: string | undefined): Promise<boolean>;
  snapshot(id: OrderId): Promise<OrderSnapshot | undefined>;
  /** The delivery: durable and idempotent, true only the first time. */
  markFulfilled(id: OrderId): Promise<boolean>;
}
