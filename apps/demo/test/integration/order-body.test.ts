import { expect, test } from "vitest";
import { createOrderBodyReader } from "../../src/store/order-input";
import { createInMemoryOrderRepository } from "../../src/store/order-repository";
import { createOrderRoutes } from "../../src/store/order-routes";
import { createOrderService } from "../../src/store/order-service";
import { fixtureCatalog } from "../fixtures/catalog.js";

test("bounds concurrent order bodies and releases the slot at the read deadline", async () => {
  const url = "http://localhost:3000/api/store/orders";
  const headers = { Origin: "http://localhost:3000", "content-type": "application/json" };
  const first = new AbortController();
  let deadlines = 0;
  const read = createOrderBodyReader({
    capacity: 1,
    deadline: () => {
      deadlines++;
      if (deadlines > 1) return new AbortController().signal;
      return first.signal;
    },
  });
  const routes = createOrderRoutes(
    createOrderService(createInMemoryOrderRepository(), fixtureCatalog()),
    read,
  );
  const item = JSON.stringify({ items: [{ productId: "p-taza", quantity: 1 }] });
  const request = (body: string) => new Request(url, { method: "POST", headers, body });
  const stream = Promise.withResolvers<ReadableStreamDefaultController<Uint8Array>>();
  const pending = routes.POST(
    new Request(url, {
      method: "POST",
      headers,
      duplex: "half",
      body: new ReadableStream<Uint8Array>({ start: (controller) => stream.resolve(controller) }),
    } as RequestInit),
  );
  try {
    expect((await routes.POST(request(item))).status).toBe(400);
    first.abort();
    const outcome = await Promise.race([
      pending.then((answer) => answer.status),
      new Promise((resolve) => setTimeout(resolve, 25, "waiting")),
    ]);
    expect(outcome).toBe(400);
    expect((await routes.POST(request(item))).status).toBe(201);
  } finally {
    try {
      (await stream.promise).close();
    } catch {
      /* The reader already cancelled this stream. */
    }
    await pending;
  }
});
