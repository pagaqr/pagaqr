import type { OrderId } from "pagaqr";
import type { Order } from "./orders";

export interface OrderRepository {
  get(id: OrderId): Promise<Order | undefined>;
  /** Stores a new order, with the digest of the buyer session that owns it when there is one. */
  insert(order: Order, owner?: string): Promise<boolean>;
  /** Replaces the order only if the stored version is still `expectedVersion`. */
  replace(order: Order, expectedVersion: number): Promise<boolean>;
  /** The digest of the buyer session that created the order; undefined if it has none. */
  ownerOf(id: OrderId): Promise<string | undefined>;
}

export function createInMemoryOrderRepository(): OrderRepository {
  const orders = new Map<OrderId, Order>();
  const owners = new Map<OrderId, string>();
  return {
    get: (id) => Promise.resolve(orders.get(id)),
    insert: (order, owner) => {
      if (orders.has(order.id)) return Promise.resolve(false);
      orders.set(order.id, order);
      if (owner !== undefined) owners.set(order.id, owner);
      return Promise.resolve(true);
    },
    replace: (order, expectedVersion) => {
      if (orders.get(order.id)?.version !== expectedVersion) return Promise.resolve(false);
      orders.set(order.id, order);
      return Promise.resolve(true);
    },
    ownerOf: (id) => Promise.resolve(owners.get(id)),
  };
}
