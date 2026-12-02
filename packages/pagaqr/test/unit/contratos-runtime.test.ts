import { expect, test } from "vitest";
import { assertNever, centavosSinValidar, PAGAQR_ENTRY } from "../../src/index.js";

test("centavosSinValidar keeps the numeric value it brands", () => {
  expect(centavosSinValidar(1999)).toBe(1999);
});

test("assertNever throws when a closed union receives an unexpected value at runtime", () => {
  expect(() => assertNever("refunded" as never)).toThrow("unexpected value: refunded");
});

test("the source entry identifies itself as the server entry", () => {
  expect(PAGAQR_ENTRY).toBe("server");
});
