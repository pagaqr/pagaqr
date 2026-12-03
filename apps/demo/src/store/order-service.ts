import type { OrderId } from "pagaqr";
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
  create(items: readonly ItemInput[], owner?: string): Promise<OrderResult>;
  change(id: OrderId, items: readonly ItemInput[]): Promise<OrderResult>;
  cancel(id: OrderId): Promise<OrderResult>;
  /** The digest of the buyer session that owns the order. */
  ownerOf(id: OrderId): Promise<string | undefined>;
}

export function createOrderService(repo: OrderRepository, catalog: Catalog): OrderService {
  const update = async (id: OrderId, apply: (order: Order) => OrderResult): Promise<OrderResult> => {
    const current = await repo.get(id);
    if (!current) return { ok: false, error: { kind: "not_found" } };
    const result = apply(current);
    if (!result.ok || result.value === current) return result;
    return (await repo.replace(result.value, current.version))
      ? result
      : { ok: false, error: { kind: "conflict" } };
  };
  return {
    create: async (items, owner) => {
      const result = createOrder(newOrderId(), catalog, items);
      if (result.ok && !(await repo.insert(result.value, owner)))
        return { ok: false, error: { kind: "conflict" } };
      return result;
    },
    change: (id, items) => update(id, (order) => changeOrder(order, catalog, items)),
    cancel: (id) => update(id, cancelOrder),
    ownerOf: (id) => repo.ownerOf(id),
  };
}
