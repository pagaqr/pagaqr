import type { OrderId } from "pagaqr";
import type { AcceptedOffer } from "../order-terms";
import type { Catalog } from "./catalog";

export const ORDER_LIMITS = Object.freeze({ maxQuantity: 10, maxLines: 20, maxTotalCentavos: 100_000_000 });

export interface ItemInput {
  readonly productId: string;
  readonly quantity: number;
}

export interface OrderLine {
  readonly productId: string;
  readonly name: string;
  readonly quantity: number;
  readonly unitPriceCentavos: number;
  readonly subtotalCentavos: number;
}

export interface Order {
  readonly id: OrderId;
  readonly version: number;
  readonly lines: readonly OrderLine[];
  readonly totalCentavos: number;
  readonly cancelled: boolean;
  readonly acceptance?: AcceptedOffer & {
    readonly orderVersion: number;
    readonly acceptedAt: string;
    /** The merchant's own delivery terms as the buyer read them; absent in a demonstration store. */
    readonly deliveryTerms?: string;
  };
}

export type OrderError = { kind: "invalid"; reason: string } | { kind: "not_found" } | { kind: "conflict" };
export type OrderResult = { ok: true; value: Order } | { ok: false; error: OrderError };

const invalid = (reason: string): OrderResult => ({ ok: false, error: { kind: "invalid", reason } });

type Priced = { ok: true; lines: OrderLine[]; total: number } | { ok: false; result: OrderResult };

/** Prices the items from the catalog; anything the browser sent besides id and quantity is ignored. */
function price(catalog: Catalog, items: unknown): Priced {
  const fail = (reason: string): Priced => ({ ok: false, result: invalid(reason) });
  if (!Array.isArray(items) || items.length === 0) return fail("empty");
  if (items.length > ORDER_LIMITS.maxLines) return fail("too_many_lines");
  const seen = new Set<string>();
  const lines: OrderLine[] = [];
  let total = 0;
  for (const item of items as unknown[]) {
    if (typeof item !== "object" || item === null) return fail("item");
    const { productId, quantity } = item as Record<string, unknown>;
    if (typeof productId !== "string") return fail("product");
    const product = catalog.find(productId);
    if (!product) return fail("unknown_product");
    if (seen.has(productId)) return fail("repeated_product");
    seen.add(productId);
    if (
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > ORDER_LIMITS.maxQuantity
    )
      return fail("quantity");
    const subtotal = product.priceCentavos * quantity;
    total += subtotal;
    lines.push({
      productId,
      name: product.name,
      quantity,
      unitPriceCentavos: product.priceCentavos,
      subtotalCentavos: subtotal,
    });
  }
  if (total <= 0 || total > ORDER_LIMITS.maxTotalCentavos) return fail("total");
  return { ok: true, lines, total };
}

export function createOrder(id: OrderId, catalog: Catalog, items: readonly ItemInput[]): OrderResult {
  const priced = price(catalog, items);
  if (!priced.ok) return priced.result;
  return {
    ok: true,
    value: { id, version: 1, lines: priced.lines, totalCentavos: priced.total, cancelled: false },
  };
}

const sameLines = (a: readonly OrderLine[], b: readonly OrderLine[]) =>
  a.length === b.length &&
  a.every((line, index) => {
    const other = b[index];
    return (
      other !== undefined &&
      line.productId === other.productId &&
      line.name === other.name &&
      line.quantity === other.quantity &&
      line.unitPriceCentavos === other.unitPriceCentavos &&
      line.subtotalCentavos === other.subtotalCentavos
    );
  });

export function changeOrder(order: Order, catalog: Catalog, items: readonly ItemInput[]): OrderResult {
  if (order.cancelled) return { ok: false, error: { kind: "conflict" } };
  const priced = price(catalog, items);
  if (!priced.ok) return priced.result;
  if (sameLines(order.lines, priced.lines)) return { ok: true, value: order };
  return {
    ok: true,
    value: { ...order, version: order.version + 1, lines: priced.lines, totalCentavos: priced.total },
  };
}

export function cancelOrder(order: Order): OrderResult {
  if (order.cancelled) return { ok: false, error: { kind: "conflict" } };
  return { ok: true, value: { ...order, version: order.version + 1, cancelled: true } };
}
