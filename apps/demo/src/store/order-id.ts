import { randomBytes } from "node:crypto";
import type { OrderId } from "pagaqr";

const FORMAT = /^[A-Za-z0-9_-]{22}$/;

/** 128 random bits in base64url: unguessable and carries no personal data or date. */
export function newOrderId(): OrderId {
  return toOrderIdUnchecked(randomBytes(16).toString("base64url"));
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
