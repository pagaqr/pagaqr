import { systemClock } from "pagaqr";
import type { OrderId } from "pagaqr";
import { ORDER_TERMS_VERSION, type AcceptedOffer } from "../order-terms";
import type { Catalog } from "./catalog";
import { keyedOrderId, newOrderId } from "./order-id";
import type { OrderRepository } from "./order-repository";
import {
  cancelOrder,
  changeOrder,
  createOrder,
  type ItemInput,
  type Order,
  type OrderResult,
} from "./orders";
import { storeTerms } from "./store-terms";

export interface OrderService {
  /** Creates an order owned by the buyer session whose digest is `owner`. */
  create(
    items: readonly ItemInput[],
    owner?: string,
    acceptedOffer?: AcceptedOffer,
    creationKey?: string,
  ): Promise<OrderResult>;
  change(id: OrderId, items: readonly ItemInput[], owner?: string): Promise<OrderResult>;
  cancel(id: OrderId, owner?: string): Promise<OrderResult>;
  /** The digest of the buyer session that owns the order. */
  ownerOf(id: OrderId): Promise<string | undefined>;
}

function matchesCreation(order: Order, items: readonly ItemInput[], offer?: AcceptedOffer): boolean {
  return (
    order.version === 1 &&
    !order.cancelled &&
    order.lines.length === items.length &&
    order.lines.every(
      ({ productId, quantity }, i) => productId === items[i]?.productId && quantity === items[i]?.quantity,
    ) &&
    order.acceptance?.termsVersion === offer?.termsVersion &&
    order.acceptance?.totalCentavos === offer?.totalCentavos
  );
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
    create: async (items, owner, acceptedOffer, creationKey) => {
      const keyed =
        owner !== undefined && creationKey !== undefined ? keyedOrderId(owner, creationKey) : undefined;
      const replay = async (): Promise<OrderResult | undefined> => {
        if (keyed === undefined) return undefined;
        const existing = await repo.get(keyed);
        if (!existing) return undefined;
        if ((await repo.ownerOf(keyed)) !== owner || !matchesCreation(existing, items, acceptedOffer))
          return { ok: false, error: { kind: "conflict" } };
        return { ok: true, value: existing };
      };
      const existing = await replay();
      if (existing) return existing;
      const result = createOrder(keyed ?? newOrderId(), catalog, items);
      if (!result.ok) return result;
      const terms = storeTerms();
      if (
        acceptedOffer &&
        (!terms ||
          acceptedOffer.termsVersion !== terms.version ||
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
              ...(terms && terms.version !== ORDER_TERMS_VERSION ? { deliveryTerms: terms.delivery } : {}),
            },
          }
        : result.value;
      if (!(await repo.insert(value, owner)))
        return (await replay()) ?? { ok: false, error: { kind: "conflict" } };
      return { ok: true, value };
    },
    change: (id, items, owner) => update(id, owner, (order) => changeOrder(order, catalog, items)),
    cancel: (id, owner) => update(id, owner, cancelOrder),
    ownerOf: (id) => repo.ownerOf(id),
  };
}
