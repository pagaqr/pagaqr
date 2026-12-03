import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isolatedDatabase } from "../../../test/setup/postgres.js";
import { resolveProfile } from "../../../test/setup/execution-profiles.js";
import { assertBuiltHead, verifyBrowserRun } from "../../../tools/ci-required.js";
import { newSeed, storeEnvironment } from "./support/environment.js";
import { HOST } from "./support/production.js";

const cwd = resolve(import.meta.dirname, "..");

async function run(): Promise<void> {
  resolveProfile(process.env);
  const launcher = process.env["npm_execpath"];
  if (!launcher) throw new Error("Run the demo browser tests through pnpm");
  const ciEvidence = process.env["PAGAQR_CI_E2E_EVIDENCE_FILE"];
  const builtSha = ciEvidence ? assertBuiltHead(process.env["GITHUB_SHA"] ?? "") : undefined;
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
  const scratch = await mkdtemp(join(tmpdir(), "pagaqr-browser-result-"));
  try {
    const file = join(scratch, "result.json");
    env["PAGAQR_E2E_RESULT_FILE"] = file;
    env["PAGAQR_E2E_BUILT_SHA"] = builtSha;
    const args = process.argv.slice(2);
    const browser = spawn(process.execPath, [playwright, "test", ...args], io);
    const [code] = (await once(browser, "exit")) as [number | null];
    process.exitCode = code ?? 1;
    if (code !== 0) return;
    const report = await readFile(file, "utf8");
    verifyBrowserRun(JSON.parse(report), args.length === 0 || Boolean(ciEvidence));
    if (ciEvidence) await writeFile(ciEvidence, report);
  } finally {
    await rm(scratch, { recursive: true });
  }
}

void run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "The demo browser tests could not run");
  process.exitCode = 1;
});
