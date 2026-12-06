import {
  buyerSessionCookie,
  buyerSessionHash,
  newBuyerSession,
  ownsOrder,
  readBuyerSession,
} from "./buyer-session";
import { badRequest, forbidden, fromStore, isHttps, notFound, toResponse } from "./http";
import { parseChangeBody, parseCreateBody, readJson } from "./order-input";
import { isCreationKey, toOrderId } from "./order-id";
import type { OrderService } from "./order-service";

export interface OrderRoutes {
  readonly POST: (request: Request) => Promise<Response>;
  readonly PATCH: (request: Request, context: { params: Promise<{ orderId: string }> }) => Promise<Response>;
}

/** The order HTTP handlers, bound to a service so tests can drive them with a fixture catalog. */
export function createOrderRoutes(service: OrderService, readBody = readJson): OrderRoutes {
  return {
    async POST(request) {
      if (!fromStore(request)) return forbidden();
      const input = parseCreateBody(await readBody(request));
      if (!input) return badRequest();
      // The order belongs to the buyer's session; a buyer without one gets it with this order.
      const secure = isHttps(request);
      const known = readBuyerSession(request.headers.get("cookie"), secure);
      const key = request.headers.get("idempotency-key") ?? undefined;
      if (key !== undefined && (!known || !isCreationKey(key))) return badRequest();
      const session = known ?? newBuyerSession();
      const response = toResponse(
        await service.create(input.items, buyerSessionHash(session), input.acceptedOffer, key),
        201,
      );
      if (key !== undefined) response.headers.set("Cache-Control", "private, no-store");
      if ((!known || key !== undefined) && response.status === 201)
        response.headers.append("Set-Cookie", buyerSessionCookie(session, secure));
      return response;
    },
    async PATCH(request, context) {
      if (!fromStore(request)) return forbidden();
      const id = toOrderId((await context.params).orderId);
      // Another session's order answers exactly like one that does not exist.
      const session = readBuyerSession(request.headers.get("cookie"), isHttps(request));
      if (!id || !session || !ownsOrder(await service.ownerOf(id), session)) return notFound();
      const owner = buyerSessionHash(session);
      const input = parseChangeBody(await readBody(request));
      if (!input) return badRequest();
      const result =
        input.kind === "cancel"
          ? await service.cancel(id, owner)
          : await service.change(id, input.items, owner);
      return toResponse(result, 200);
    },
  };
}
