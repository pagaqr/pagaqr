import "server-only";
import type { Order } from "../store/orders";

/** What the order page hands the buyer checkout: one read of the order, and the merchant's registered name. */
export interface CheckoutProps {
  readonly orderId: string;
  readonly orderVersion: number;
  readonly totalCentavos: number;
  readonly merchantName: string;
}

type Env = Readonly<Record<string, string | undefined>>;

/** The checkout props of an open order; undefined while the store has no merchant name to show. */
export function checkoutPropsFor(order: Order, env: Env = process.env): CheckoutProps | undefined {
  const merchantName = env["PAGAQR_MERCHANT_NAME"]?.trim();
  if (!merchantName || order.cancelled) return undefined;
  // Version and total come from the same read, so the checkout charges exactly what the buyer sees.
  return { orderId: order.id, orderVersion: order.version, totalCentavos: order.totalCentavos, merchantName };
}
