import { badRequest, notFound, toResponse } from "./http";
import { parseChangeBody, parseCreateBody, readJson } from "./order-input";
import { toOrderId } from "./order-id";
import type { OrderService } from "./order-service";

export interface OrderRoutes {
  readonly POST: (request: Request) => Promise<Response>;
  readonly PATCH: (request: Request, context: { params: Promise<{ orderId: string }> }) => Promise<Response>;
}

/** The order HTTP handlers, bound to a service so tests can drive them with a fixture catalog. */
export function createOrderRoutes(service: OrderService): OrderRoutes {
  return {
    async POST(request) {
      const items = parseCreateBody(await readJson(request));
      if (!items) return badRequest();
      return toResponse(await service.create(items), 201);
    },
    async PATCH(request, context) {
      const id = toOrderId((await context.params).orderId);
      if (!id) return notFound();
      const input = parseChangeBody(await readJson(request));
      if (!input) return badRequest();
      const result =
        input.kind === "cancel" ? await service.cancel(id) : await service.change(id, input.items);
      return toResponse(result, 200);
    },
  };
}
