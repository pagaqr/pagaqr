import { createHash, timingSafeEqual } from "node:crypto";
import type { OrderId } from "pagaqr";
import { expect, test, vi } from "vitest";
import { createOrderAccess } from "../../src/pagaqr/access";

vi.mock("node:crypto", async (original) => {
  const crypto = await original<typeof import("node:crypto")>();
  return { ...crypto, timingSafeEqual: vi.fn(crypto.timingSafeEqual) };
});

test("looks up and compares alike for a missing or foreign order", async () => {
  const foreign = "foreign" as OrderId;
  const absent = "absent" as OrderId;
  const stranger = "C".repeat(22);
  const digest = createHash("sha256").update("B".repeat(22)).digest("hex");
  const ownerOf = vi.fn((id: OrderId) => Promise.resolve(id === foreign ? digest : undefined));
  const authorize = createOrderAccess(ownerOf);
  const request = new Request("http://localhost/api/pagaqr/orders", {
    headers: { cookie: "pagaqr_buyer=" + stranger },
  });
  expect(await authorize(request, absent)).toBe(false);
  expect(await authorize(request, foreign)).toBe(false);
  expect(ownerOf.mock.calls).toEqual([[absent], [foreign]]);
  const compare = vi.mocked(timingSafeEqual);
  expect(compare).toHaveBeenCalledTimes(2);
  expect(compare.mock.calls.map(([stored, presented]) => [stored.byteLength, presented.byteLength])).toEqual([
    [32, 32],
    [32, 32],
  ]);
});
