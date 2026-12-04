import { systemClock } from "pagaqr";
import type { OrderId } from "pagaqr";
import { ORDER_TERMS_VERSION, type AcceptedOffer } from "../order-terms";
import type { Catalog } from "./catalog";
import { newOrderId } from "./order-id";
import type { OrderRepository } from "./order-repository";
import {
  cancelOrder,
  changeOrder,
  createOrder,
  type ItemInput,
  type Order,
  type OrderResult,
} from "./orders";

export interface OrderService {
  /** Creates an order owned by the buyer session whose digest is `owner`. */
  create(items: readonly ItemInput[], owner?: string, acceptedOffer?: AcceptedOffer): Promise<OrderResult>;
  change(id: OrderId, items: readonly ItemInput[], owner?: string): Promise<OrderResult>;
  cancel(id: OrderId, owner?: string): Promise<OrderResult>;
  /** The digest of the buyer session that owns the order. */
  ownerOf(id: OrderId): Promise<string | undefined>;
}

export function createOrderService(repo: OrderRepository, catalog: Catalog): OrderService {
  const update = async (
    id: OrderId,
    owner: string | undefined,
    apply: (order: Order) => OrderResult,
  ): Promise<OrderResult> => {
    const current = await repo.get(id);
    if (!current) return { ok: false, error: { kind: "not_found" } };
    const result = apply(current);
    if (result.ok && (await repo.replace(result.value, current.version, owner))) return result;
    if (owner !== undefined && (await repo.ownerOf(id)) !== owner)
      return { ok: false, error: { kind: "not_found" } };
    return result.ok ? { ok: false, error: { kind: "conflict" } } : result;
  };
  return {
    create: async (items, owner, acceptedOffer) => {
      const result = createOrder(newOrderId(), catalog, items);
      if (!result.ok) return result;
      if (
        acceptedOffer &&
        (acceptedOffer.termsVersion !== ORDER_TERMS_VERSION ||
          acceptedOffer.totalCentavos !== result.value.totalCentavos)
      )
        return { ok: false, error: { kind: "conflict" } };
      const value: Order = acceptedOffer
        ? {
            ...result.value,
            acceptance: {
              ...acceptedOffer,
              orderVersion: result.value.version,
              acceptedAt: systemClock.now().toISOString(),
            },
          }
        : result.value;
      if (!(await repo.insert(value, owner))) return { ok: false, error: { kind: "conflict" } };
      return { ok: true, value };
    },
    change: (id, items, owner) => update(id, owner, (order) => changeOrder(order, catalog, items)),
    cancel: (id, owner) => update(id, owner, cancelOrder),
    ownerOf: (id) => repo.ownerOf(id),
  };
}
