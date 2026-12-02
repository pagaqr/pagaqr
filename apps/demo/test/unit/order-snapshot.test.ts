import { describe, expect, test } from "vitest";
import { createInMemoryOrderRepository } from "../../src/store/order-repository.js";
import { createOrderService } from "../../src/store/order-service.js";
import { createOrderSnapshotPort } from "../../src/store/order-snapshot.js";
import { toOrderId } from "../../src/store/order-id.js";
import type { OrderId } from "pagaqr";
import { fixtureCatalog } from "../fixtures/catalog.js";

const setup = () => {
  const repo = createInMemoryOrderRepository();
  return { service: createOrderService(repo, fixtureCatalog()), port: createOrderSnapshotPort(repo) };
};

describe("order snapshot", () => {
  test("reports the current version of the order", async () => {
    const { service, port } = setup();
    const created = await service.create([{ productId: "p-taza", quantity: 1 }]);
    if (!created.ok) throw new Error("expected an order");
    const id = created.value.id;
    await service.change(id, [{ productId: "p-taza", quantity: 2 }]);
    await service.change(id, [{ productId: "p-playera", quantity: 1 }]);
    expect(await port.getOrderSnapshot(id)).toEqual({
      orderId: id,
      version: 3,
      total: 29950,
      cancelled: false,
    });
    await service.cancel(id);
    expect(await port.getOrderSnapshot(id)).toEqual({
      orderId: id,
      version: 4,
      total: 29950,
      cancelled: true,
    });
  });

  test("answers undefined for an unknown or malformed order without throwing", async () => {
    const { port } = setup();
    const unknown = toOrderId("AAAAAAAAAAAAAAAAAAAAAA");
    expect(unknown).toBeDefined();
    expect(await port.getOrderSnapshot(unknown as OrderId)).toBeUndefined();
    expect(await port.getOrderSnapshot("../etc" as OrderId)).toBeUndefined();
  });
});
