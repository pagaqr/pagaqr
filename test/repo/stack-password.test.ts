import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("requires an explicit password everywhere the stack injects it", () => {
  const compose = readFileSync(new URL("../../compose.yaml", import.meta.url), "utf8");
  const expressions = Array.from(
    compose.matchAll(/\$\{PAGAQR_STACK_DB_PASSWORD[^}]*\}/g),
    ([value]) => value,
  );
  expect(expressions.length).toBeGreaterThan(0);
  for (const expression of expressions)
    expect(expression).toBe("${PAGAQR_STACK_DB_PASSWORD:?Set PAGAQR_STACK_DB_PASSWORD}");
});
