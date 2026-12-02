import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");

const PUBLISHABLE: Record<string, string> = {
  pagaqr: "packages/pagaqr",
  "@pagaqr/postgres": "packages/postgres",
  "@pagaqr/mysql": "packages/mysql",
  "@pagaqr/mongodb": "packages/mongodb",
  "@pagaqr/dynamodb": "packages/dynamodb",
  "@pagaqr/express": "packages/express",
  "@pagaqr/checkout-react": "packages/checkout-react",
  "@pagaqr/check": "packages/check",
  "@pagaqr/mcp": "packages/mcp",
};

function manifest(dir: string): Record<string, unknown> {
  const path = join(ROOT, dir, "package.json");
  expect(existsSync(path), `${path} exists`).toBe(true);
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

describe("publishable packages", () => {
  for (const [name, dir] of Object.entries(PUBLISHABLE)) {
    test(`${name} lives in ${dir}, is public ESM under Apache-2.0 and requires Node 24 or newer`, () => {
      const m = manifest(dir);
      expect(m["name"]).toBe(name);
      expect(m["private"]).not.toBe(true);
      expect(m["type"]).toBe("module");
      expect(m["license"]).toBe("Apache-2.0");
      expect((m["engines"] as Record<string, string>)["node"]).toBe(">=24");
    });
  }
});

test("the demo store is a private workspace package", () => {
  const m = manifest("apps/demo");
  expect(m["name"]).toBe("@pagaqr/demo");
  expect(m["private"]).toBe(true);
});
