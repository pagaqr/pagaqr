import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const demoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Payment settings with trap values: none of them may end up in what the browser downloads. */
const TRAPS = {
  DATABASE_URL: "postgres://pagaqr:trap-build-db-password@127.0.0.1:5432/trap",
  PEY_API_KEY: "trap-build-pey-api-key-0123456789",
  // A simulator's key: in the CI, `pagaqr-check env` stops the build for a pey key that does not point to loopback.
  PEY_BASE_URL: "http://127.0.0.1:4010",
  PEY_WEBHOOK_SECRETS: "whsec_dHJhcGJ1aWxkd2ViaG9va3NlY3JldDAxMjM0NTY3",
  PAGAQR_PHONE_KEY_SECRET: "trap-build-phone-key-secret-0123456789",
  CRON_SECRET: "trap-build-cron-secret-0123456789abcdef",
};

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });

test(
  "builds the store for production without any payment secret in the browser files",
  { timeout: 240_000 },
  () => {
    // The pnpm running the tests: on Windows a bare "pnpm" is a .cmd shim that spawnSync cannot start.
    const launcher = process.env["npm_execpath"];
    if (!launcher) throw new Error("Run the demo tests through pnpm");
    const [command, args] = /\.[cm]?js$/i.test(launcher)
      ? [process.execPath, [launcher, "run", "build"]]
      : [launcher, ["run", "build"]];
    const result = spawnSync(command, args, {
      cwd: demoRoot,
      encoding: "utf8",
      env: { ...process.env, ...TRAPS, NEXT_TELEMETRY_DISABLED: "1" },
      windowsHide: true,
    });
    expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
    const leaks = files(join(demoRoot, ".next", "static")).filter((path) => {
      const text = readFileSync(path, "latin1");
      return Object.values(TRAPS).some((trap) => text.includes(trap));
    });
    expect(leaks).toEqual([]);
  },
);
