import { createHash, randomBytes } from "node:crypto";
import type { OrderId } from "pagaqr";

const FORMAT = /^[A-Za-z0-9_-]{22}$/;

/** 128 random bits in base64url: unguessable and carries no personal data or date. */
export function newOrderId(): OrderId {
  return toOrderIdUnchecked(randomBytes(16).toString("base64url"));
}

export const ORDER_IDEMPOTENCY = { header: "pagaqr-order-idempotency", version: "buyer-key-v1" } as const;

export function isCreationKey(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value) && Buffer.from(value, "base64url").toString("base64url") === value;
}

/** The same buyer and key select the same primary key in the order repository. */
export function keyedOrderId(owner: string, key: string): OrderId {
  const digest = createHash("sha256")
    .update(JSON.stringify(["pagaqr-order-create", owner, key]))
    .digest();
  return toOrderIdUnchecked(digest.subarray(0, 16).toString("base64url"));
}

export function isOrderId(value: unknown): value is OrderId {
  return typeof value === "string" && FORMAT.test(value);
}

export function toOrderId(value: string): OrderId | undefined {
  return isOrderId(value) ? value : undefined;
}

function toOrderIdUnchecked(value: string): OrderId {
  return value as OrderId; // the only place a string becomes an OrderId
}
