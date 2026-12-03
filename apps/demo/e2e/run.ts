import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { isolatedDatabase } from "../../../test/setup/postgres.js";
import { resolveProfile } from "../../../test/setup/execution-profiles.js";
import { newSeed, storeEnvironment } from "./support/environment.js";
import { HOST } from "./support/production.js";

const cwd = resolve(import.meta.dirname, "..");

async function run(): Promise<void> {
  resolveProfile(process.env);
  const launcher = process.env["npm_execpath"];
  if (!launcher) throw new Error("Run the demo browser tests through pnpm");
  const playwright = createRequire(import.meta.url).resolve("@playwright/test/cli");
  const seed = newSeed();
  const database = await isolatedDatabase();
  // Build and runtime receive the same synthetic credentials, so a build-time leak can be detected too.
  const env = storeEnvironment(seed, database.url, `http://${HOST}`, {
    baseUrl: `http://${HOST}:1`,
    bankAccountId: "build-only-account",
  });
  const io = { cwd, env, stdio: "inherit" as const, windowsHide: true };
  try {
    const buildIo = { ...io, timeout: 240_000 };
    const build = ["run", "build"];
    if (/\.[cm]?js$/i.test(launcher)) execFileSync(process.execPath, [launcher, ...build], buildIo);
    else execFileSync(launcher, build, { ...buildIo, shell: /\.cmd$/i.test(launcher) });
  } finally {
    await database.dispose();
  }
  const browser = spawn(process.execPath, [playwright, "test", ...process.argv.slice(2)], io);
  const [code] = (await once(browser, "exit")) as [number | null];
  process.exitCode = code ?? 1;
}

void run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "The demo browser tests could not run");
  process.exitCode = 1;
});
