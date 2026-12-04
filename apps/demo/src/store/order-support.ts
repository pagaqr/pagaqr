import { systemClock } from "pagaqr";
import { buyerSessionHash, readBuyerSession } from "./buyer-session";
import { fromStore, isHttps } from "./http";
import { toOrderId } from "./order-id";
import type { OrderRepository } from "./order-repository";

const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers: privateHeaders });

export function createOrderSupportRoute(repository: OrderRepository) {
  return async (request: Request, context: { params: Promise<{ orderId: string }> }) => {
    if (!fromStore(request)) return fail("forbidden", 403);
    const orderId = toOrderId((await context.params).orderId);
    const session = readBuyerSession(request.headers.get("cookie"), isHttps(request));
    if (!orderId || !session) return fail("not_found", 404);
    try {
      const accepted = await repository.requestSupport(orderId, buyerSessionHash(session), systemClock.now());
      if (accepted === "unavailable") return fail("unavailable", 503);
      if (!accepted) return fail("not_found", 404);
      return Response.json({ requested: true }, { status: 202, headers: privateHeaders });
    } catch {
      return fail("unavailable", 503);
    }
  };
}
