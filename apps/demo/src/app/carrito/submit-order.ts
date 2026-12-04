import type { AcceptedOffer } from "../../order-terms";
import type { CartLine } from "../cart-storage";

export type SubmitResult = { ok: true; orderId: string } | { ok: false; message: string };

const RETRY = "No pudimos crear tu pedido. Inténtalo de nuevo en un momento.";
const CHECK = "No pudimos crear tu pedido. Revisa las cantidades del carrito.";

/** Sends the cart to the store; never throws, so the caller can always re-enable the button. */
export async function submitOrder(
  fetchFn: typeof fetch,
  lines: readonly CartLine[],
  acceptedOffer?: AcceptedOffer,
): Promise<SubmitResult> {
  try {
    const response = await fetchFn("/api/store/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        items: lines.map(({ productId, quantity }) => ({ productId, quantity })),
        ...(acceptedOffer ? { acceptedOffer } : {}),
      }),
    });
    if (response.status === 400) return { ok: false, message: CHECK };
    if (response.status === 409 && acceptedOffer)
      return { ok: false, message: "El total o las condiciones cambiaron. Recarga y revisa tu carrito." };
    if (!response.ok) return { ok: false, message: RETRY };
    const body = (await response.json()) as { id?: unknown };
    return typeof body.id === "string" ? { ok: true, orderId: body.id } : { ok: false, message: RETRY };
  } catch {
    return { ok: false, message: RETRY };
  }
}
