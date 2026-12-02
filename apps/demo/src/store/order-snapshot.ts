import { centavos, type OrderId, type OrderSnapshot, type OrderSnapshotPort } from "pagaqr";
import { isOrderId } from "./order-id";
import type { OrderRepository } from "./order-repository";

/** What the SDK reads of an order: its current version, total and whether it was cancelled. */
export function createOrderSnapshotPort(repo: OrderRepository): OrderSnapshotPort {
  return {
    async getOrderSnapshot(orderId: OrderId): Promise<OrderSnapshot | undefined> {
      if (!isOrderId(orderId)) return undefined;
      const order = await repo.get(orderId);
      if (!order) return undefined;
      const total = centavos(order.totalCentavos);
      if (!total.ok) return undefined;
      return { orderId: order.id, version: order.version, total: total.value, cancelled: order.cancelled };
    },
  };
}
