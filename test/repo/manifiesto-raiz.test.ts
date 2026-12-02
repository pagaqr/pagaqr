import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");
const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as Record<string, unknown>;

test("the root manifest pins pnpm 12.25.1 as the package manager", () => {
  expect(manifest["packageManager"]).toBe("pnpm@12.25.1");
});

test("the root workspace only admits the Node lines its tooling supports (24 and 26 or newer)", () => {
  expect((manifest["engines"] as Record<string, string>)["node"]).toBe("^24.0.0 || >=26.0.0");
});
