import { readJsonBody } from "pagaqr/fetch";
import type { ItemInput } from "./orders";

export type ChangeInput = { kind: "items"; items: readonly ItemInput[] } | { kind: "cancel" };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasOnlyKeys = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).every((key) => keys.includes(key));

/** Accepts only `{ productId, quantity }` items; any other field (a price, a total) rejects the body. */
function parseItems(value: unknown): readonly ItemInput[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items: ItemInput[] = [];
  for (const item of value as unknown[]) {
    if (!isRecord(item) || !hasOnlyKeys(item, ["productId", "quantity"])) return undefined;
    const { productId, quantity } = item;
    if (typeof productId !== "string" || typeof quantity !== "number") return undefined;
    items.push({ productId, quantity });
  }
  return items;
}

export function parseCreateBody(body: unknown): readonly ItemInput[] | undefined {
  if (!isRecord(body) || !hasOnlyKeys(body, ["items"])) return undefined;
  return parseItems(body["items"]);
}

export function parseChangeBody(body: unknown): ChangeInput | undefined {
  if (!isRecord(body)) return undefined;
  if (hasOnlyKeys(body, ["cancel"]) && body["cancel"] === true) return { kind: "cancel" };
  if (!hasOnlyKeys(body, ["items"])) return undefined;
  const items = parseItems(body["items"]);
  return items ? { kind: "items", items } : undefined;
}

const MAX_ORDER_BODY_BYTES = 16_384;

/** Orders carry only product identifiers and quantities. */
export async function readJson(request: Request): Promise<unknown> {
  const result = await readJsonBody(request, MAX_ORDER_BODY_BYTES);
  return result.ok ? result.value : undefined;
}
