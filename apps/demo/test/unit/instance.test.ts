import { expect, test, vi } from "vitest";

test("shares one order store across separately loaded modules", async () => {
  const first = await import("../../src/store/instance");
  const created = await first.orderService.create([{ productId: "taza-barro", quantity: 1 }]);
  if (!created.ok) throw new Error("expected an order");
  vi.resetModules();
  const second = await import("../../src/store/instance");
  expect(second.orderRepository).toBe(first.orderRepository);
  expect(await second.orderRepository.get(created.value.id)).toBeDefined();
});
