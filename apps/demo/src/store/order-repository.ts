import type { OrderId } from "pagaqr";
import type { Order } from "./orders";

export interface PaymentSummary {
  readonly paidAt: string;
  readonly totalCentavos: number;
}

export interface OrderRepository {
  get(id: OrderId): Promise<Order | undefined>;
  /** Stores a new order, with the digest of the buyer session that owns it when there is one. */
  insert(order: Order, owner?: string): Promise<boolean>;
  /** Replaces the expected version under the buyer association when a buyer acts. */
  replace(order: Order, expectedVersion: number, owner?: string): Promise<boolean>;
  /** The digest of the buyer session that created the order; undefined if it has none. */
  ownerOf(id: OrderId): Promise<string | undefined>;
  /** Records the order as delivered; true only the first time, so a retried delivery never repeats its effect. */
  markFulfilled(id: OrderId): Promise<boolean>;
  requestSupport(id: OrderId, owner: string, requestedAt: Date): Promise<boolean | "unavailable">;
  /** Records first availability of a notice version to the owner of this order. */
  recordPrivacyNotice(id: OrderId, version: string, availableAt: Date): Promise<boolean>;
  paymentSummary?(
    id: OrderId,
    owner: string,
    notice: string,
    consentedAt: Date,
  ): Promise<PaymentSummary | undefined>;
}

export function createInMemoryOrderRepository(): OrderRepository {
  const orders = new Map<OrderId, Order>();
  const owners = new Map<OrderId, string>();
  const fulfilled = new Set<OrderId>();
  const notices = new Map<OrderId, Map<string, Date>>();
  return {
    get: (id) => Promise.resolve(orders.get(id)),
    insert: (order, owner) => {
      if (orders.has(order.id)) return Promise.resolve(false);
      orders.set(order.id, order);
      if (owner !== undefined) owners.set(order.id, owner);
      return Promise.resolve(true);
    },
    replace: (order, expectedVersion, owner) => {
      if (
        orders.get(order.id)?.version !== expectedVersion ||
        (owner !== undefined && owners.get(order.id) !== owner)
      )
        return Promise.resolve(false);
      orders.set(order.id, order);
      return Promise.resolve(true);
    },
    ownerOf: (id) => Promise.resolve(owners.get(id)),
    recordPrivacyNotice: (id, version, availableAt) => {
      if (!orders.has(id)) return Promise.resolve(false);
      const versions = notices.get(id) ?? new Map<string, Date>();
      if (versions.has(version)) return Promise.resolve(false);
      versions.set(version, availableAt);
      notices.set(id, versions);
      return Promise.resolve(true);
    },
    requestSupport: (id, owner) => Promise.resolve(owners.get(id) === owner ? "unavailable" : false),
    markFulfilled: (id) => {
      if (!orders.has(id) || fulfilled.has(id)) return Promise.resolve(false);
      fulfilled.add(id);
      return Promise.resolve(true);
    },
  };
}
