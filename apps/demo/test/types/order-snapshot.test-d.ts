import type { OrderSnapshotPort } from "pagaqr";
import { expectTypeOf, test } from "vitest";
import { createInMemoryOrderRepository } from "../../src/store/order-repository.js";
import { createOrderSnapshotPort } from "../../src/store/order-snapshot.js";

test("the store's snapshot port is the SDK's port, without conversions", () => {
  const port: OrderSnapshotPort = createOrderSnapshotPort(createInMemoryOrderRepository());
  expectTypeOf(port).toExtend<OrderSnapshotPort>();
});
