import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const demoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

test("builds the store for production", { timeout: 240_000 }, () => {
  // The pnpm running the tests: on Windows a bare "pnpm" is a .cmd shim that spawnSync cannot start.
  const launcher = process.env["npm_execpath"];
  if (!launcher) throw new Error("Run the demo tests through pnpm");
  const [command, args] = /\.[cm]?js$/i.test(launcher)
    ? [process.execPath, [launcher, "run", "build"]]
    : [launcher, ["run", "build"]];
  const result = spawnSync(command, args, {
    cwd: demoRoot,
    encoding: "utf8",
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    windowsHide: true,
  });
  expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
});
