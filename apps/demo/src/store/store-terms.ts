import "server-only";
import { createHash } from "node:crypto";
import { ORDER_TERMS_VERSION, type StoreTerms } from "../order-terms.ts";

const DEMO_DELIVERY = "Esta tienda es una demostración. Los productos no se envían.";
const MAX_LENGTH = 500;

export const isDeliveryTerms = (value: string) => value.trim() !== "" && value.trim().length <= MAX_LENGTH;

/**
 * The delivery terms in force. A merchant writes its own, and each text gets its own version, so an order
 * accepted under other terms is never charged. Only a store outside production may call itself a demonstration.
 */
export function storeTerms(
  env: Readonly<Record<string, string | undefined>> = process.env,
): StoreTerms | undefined {
  const delivery = env["PAGAQR_DELIVERY_TERMS"]?.trim();
  if (delivery) {
    if (!isDeliveryTerms(delivery)) return undefined;
    const digest = createHash("sha256").update(delivery).digest("hex").slice(0, 12);
    return { delivery, version: `${ORDER_TERMS_VERSION}.${digest}` };
  }
  if (env["PAGAQR_ENVIRONMENT"] === "production") return undefined;
  return { delivery: DEMO_DELIVERY, version: ORDER_TERMS_VERSION };
}
