import { readJsonBody } from "pagaqr/fetch";
import type { AcceptedOffer } from "../order-terms";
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

export function parseCreateBody(
  body: unknown,
): { items: readonly ItemInput[]; acceptedOffer?: AcceptedOffer } | undefined {
  if (!isRecord(body) || !hasOnlyKeys(body, ["items", "acceptedOffer"])) return undefined;
  const items = parseItems(body["items"]);
  if (!items) return undefined;
  const offer = body["acceptedOffer"];
  if (offer === undefined) return { items };
  if (!isRecord(offer) || !hasOnlyKeys(offer, ["termsVersion", "totalCentavos"])) return undefined;
  const { termsVersion, totalCentavos } = offer;
  if (
    typeof termsVersion !== "string" ||
    typeof totalCentavos !== "number" ||
    !Number.isSafeInteger(totalCentavos)
  )
    return undefined;
  return { items, acceptedOffer: { termsVersion, totalCentavos } };
}

export function parseChangeBody(body: unknown): ChangeInput | undefined {
  if (!isRecord(body)) return undefined;
  if (hasOnlyKeys(body, ["cancel"]) && body["cancel"] === true) return { kind: "cancel" };
  if (!hasOnlyKeys(body, ["items"])) return undefined;
  const items = parseItems(body["items"]);
  return items ? { kind: "items", items } : undefined;
}

const MAX_ORDER_BODY_BYTES = 16_384;

/** Limits the work on JSON bodies across POST and PATCH before sending anything downstream. */
export function createOrderBodyReader({
  capacity,
  deadline,
}: {
  capacity: number;
  deadline: () => AbortSignal;
}) {
  let active = 0;
  return async (request: Request): Promise<unknown> => {
    if (active >= capacity) return undefined;
    active++;
    try {
      const result = await readJsonBody(request, MAX_ORDER_BODY_BYTES, deadline());
      return result.ok ? result.value : undefined;
    } finally {
      active--;
    }
  };
}

export const readJson = createOrderBodyReader({ capacity: 16, deadline: () => AbortSignal.timeout(5_000) });
