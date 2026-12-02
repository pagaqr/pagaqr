import type { OrderId } from "pagaqr";
import type { Order } from "./orders";

export interface OrderRepository {
  get(id: OrderId): Promise<Order | undefined>;
  insert(order: Order): Promise<boolean>;
  /** Replaces the order only if the stored version is still `expectedVersion`. */
  replace(order: Order, expectedVersion: number): Promise<boolean>;
}

export function createInMemoryOrderRepository(): OrderRepository {
  const orders = new Map<OrderId, Order>();
  return {
    get: (id) => Promise.resolve(orders.get(id)),
    insert: (order) => {
      if (orders.has(order.id)) return Promise.resolve(false);
      orders.set(order.id, order);
      return Promise.resolve(true);
    },
    replace: (order, expectedVersion) => {
      if (orders.get(order.id)?.version !== expectedVersion) return Promise.resolve(false);
      orders.set(order.id, order);
      return Promise.resolve(true);
    },
  };
}
