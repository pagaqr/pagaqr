import {
  buyerSessionCookie,
  buyerSessionHash,
  newBuyerSession,
  ownsOrder,
  readBuyerSession,
} from "./buyer-session";
import { badRequest, forbidden, fromStore, notFound, toResponse } from "./http";
import { parseChangeBody, parseCreateBody, readJson } from "./order-input";
import { toOrderId } from "./order-id";
import type { OrderService } from "./order-service";

const isHttps = (request: Request) => new URL(request.url).protocol === "https:";

export interface OrderRoutes {
  readonly POST: (request: Request) => Promise<Response>;
  readonly PATCH: (request: Request, context: { params: Promise<{ orderId: string }> }) => Promise<Response>;
}

/** The order HTTP handlers, bound to a service so tests can drive them with a fixture catalog. */
export function createOrderRoutes(service: OrderService): OrderRoutes {
  return {
    async POST(request) {
      if (!fromStore(request)) return forbidden();
      const items = parseCreateBody(await readJson(request));
      if (!items) return badRequest();
      // The order belongs to the buyer's session; a buyer without one gets it with this order.
      const known = readBuyerSession(request.headers.get("cookie"), isHttps(request));
      const session = known ?? newBuyerSession();
      const response = toResponse(await service.create(items, buyerSessionHash(session)), 201);
      if (!known && response.status === 201)
        response.headers.append("Set-Cookie", buyerSessionCookie(session, isHttps(request)));
      return response;
    },
    async PATCH(request, context) {
      if (!fromStore(request)) return forbidden();
      const id = toOrderId((await context.params).orderId);
      // Another session's order answers exactly like one that does not exist.
      if (
        !id ||
        !ownsOrder(
          await service.ownerOf(id),
          readBuyerSession(request.headers.get("cookie"), isHttps(request)),
        )
      )
        return notFound();
      const input = parseChangeBody(await readJson(request));
      if (!input) return badRequest();
      const result =
        input.kind === "cancel" ? await service.cancel(id) : await service.change(id, input.items);
      return toResponse(result, 200);
    },
  };
}
