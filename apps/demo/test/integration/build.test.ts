import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const demoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

test("builds the store for production", { timeout: 240_000 }, () => {
  const result = spawnSync("pnpm", ["exec", "next", "build"], {
    cwd: demoRoot,
    encoding: "utf8",
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  });
  expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
});
