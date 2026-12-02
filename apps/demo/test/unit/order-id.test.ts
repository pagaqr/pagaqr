import { describe, expect, test } from "vitest";
import { isOrderId, newOrderId, toOrderId } from "../../src/store/order-id.js";

describe("order id", () => {
  test("creates identifiers that cannot be guessed", () => {
    const id = newOrderId();
    expect(id).toMatch(/^[A-Za-z0-9_-]{22,}$/);
    expect(Buffer.from(id, "base64url").length).toBeGreaterThanOrEqual(16);
  });

  test("creates a thousand distinct identifiers without a shared sequence", () => {
    const ids = Array.from({ length: 1000 }, () => newOrderId());
    expect(new Set(ids).size).toBe(1000);
    const sorted = [...ids].sort();
    let longest = 0;
    for (let i = 1; i < sorted.length; i += 1) {
      const a = sorted[i - 1] ?? "";
      const b = sorted[i] ?? "";
      let n = 0;
      while (n < a.length && a[n] === b[n]) n += 1;
      longest = Math.max(longest, n);
    }
    // 1,000 random base64url strings share at most a few leading characters by chance.
    expect(longest).toBeLessThanOrEqual(5);
  });

  test("carries no personal data nor the date", () => {
    const id = newOrderId();
    expect(id).not.toMatch(/@|\d{10}/);
    expect(id).not.toContain(new Date().toISOString().slice(0, 10));
    expect(id).not.toContain(String(Date.now()).slice(0, 8));
  });

  test("accepts only the identifier format", () => {
    expect(isOrderId(newOrderId())).toBe(true);
    expect(isOrderId("abc")).toBe(false);
    expect(isOrderId("x/../y-aaaaaaaaaaaaaaaaaaaa")).toBe(false);
    expect(isOrderId("A".repeat(23))).toBe(false);
    expect(toOrderId("abc")).toBeUndefined();
  });
});
