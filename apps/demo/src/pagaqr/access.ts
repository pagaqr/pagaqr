import "server-only";
import type { OrderId } from "pagaqr";
import type { AuthorizeOrderAccess } from "pagaqr/fetch";
import { buyerSessionHash, ownsOrder, readBuyerSession } from "../store/buyer-session";

/**
 * The payment routes open an order only to the buyer session that created it. The session id the SDK receives is the
 * session's digest: stable for the buyer, and never the cookie itself.
 */
export function createOrderAccess(
  ownerOf: (id: OrderId) => Promise<string | undefined>,
): AuthorizeOrderAccess {
  return async (request, orderId) => {
    const session = readBuyerSession(
      request.headers.get("cookie"),
      new URL(request.url).protocol === "https:",
    );
    if (!session || !ownsOrder(await ownerOf(orderId), session)) return false;
    return { sessionId: buyerSessionHash(session) };
  };
}
