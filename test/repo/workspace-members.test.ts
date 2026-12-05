import { execSync, spawnSync } from "node:child_process";
import { join } from "node:path";
import { expect, test } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");

test("pnpm itself discovers the publishable packages and private workspace members", () => {
  // A single command string: on Windows pnpm is a .cmd shim that needs a shell.
  const output = execSync("pnpm -r ls --depth -1 --json", { cwd: ROOT, encoding: "utf8" });
  const names = (JSON.parse(output) as Array<{ name: string }>).map((m) => m.name).sort();
  expect(names).toEqual(
    [
      "@pagaqr/check",
      "@pagaqr/checkout-react",
      "@pagaqr/compose-shop",
      "@pagaqr/demo",
      "@pagaqr/dynamodb",
      "@pagaqr/example-express-mysql",
      "@pagaqr/express",
      "@pagaqr/mcp",
      "@pagaqr/mongodb",
      "@pagaqr/mysql",
      "@pagaqr/pey-capture",
      "@pagaqr/postgres",
      "pagaqr",
      "pagaqr-monorepo",
    ].sort(),
  );
});

test("a Vitest selection that matches no test file fails instead of passing", () => {
  const result = spawnSync("pnpm vitest run --project repo test/repo/no-such-file.test.ts", {
    cwd: ROOT,
    encoding: "utf8",
    shell: true,
  });
  expect(result.status).not.toBe(0);
});
