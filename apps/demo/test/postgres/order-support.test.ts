import { expect, test } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";
import { buyerSessionHash, buyerSessionCookie, newBuyerSession } from "../../src/store/buyer-session";
import * as support from "../../src/store/order-support";
import { listOrderSupport } from "../../src/store/privacy-evidence";
import type { OrderRepository } from "../../src/store/order-repository";
import { openOrder } from "../support/order-repository-contract";

test("delivers one support case to the operator for the buyer of the order", async () => {
  const db = await isolatedDatabase();
  try {
    await migrateStore(db.pool);
    const repository = createPostgresOrderRepository(db.pool);
    const order = openOrder();
    const buyer = newBuyerSession();
    await repository.insert(order, buyerSessionHash(buyer));
    const create = Reflect.get(support, "createOrderSupportRoute") as (
      repo: OrderRepository,
    ) => (request: Request, context: { params: Promise<{ orderId: string }> }) => Promise<Response>;
    expect(create).toBeTypeOf("function");
    const route = create(repository);
    const submit = (session: string, orderId = order.id, origin = "http://localhost") =>
      route(
        new Request("http://localhost/api/store/orders/" + orderId + "/support", {
          method: "POST",
          headers: { Origin: origin, cookie: buyerSessionCookie(session, false).split(";")[0] ?? "" },
        }),
        { params: Promise.resolve({ orderId }) },
      );
    expect((await submit(newBuyerSession())).status).toBe(404);
    expect((await submit(buyer, openOrder().id)).status).toBe(404);
    expect((await submit(buyer, order.id, "http://other.example.test")).status).toBe(403);
    const response = await submit(buyer);
    expect(response.status).toBe(202);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((await submit(buyer)).status).toBe(202);
    expect(await listOrderSupport(db.pool, null)).toEqual([
      { order_id: order.id, requested_at: expect.any(Date) },
    ]);
    expect(await listOrderSupport(db.pool, order.id)).toEqual([]);
  } finally {
    await db.dispose();
  }
});
