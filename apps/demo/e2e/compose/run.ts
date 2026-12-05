import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { resolveProfile } from "../../../../test/setup/execution-profiles.js";
import inventory from "../../../../test/setup/ci-compose-browser-inventory.json" with { type: "json" };
import { verifyBrowserRun } from "../../../../tools/ci-required.js";
import { MERCHANT, newSeed, selectPort, sentinels } from "../support/environment.js";

const cwd = resolve(import.meta.dirname, "..", "..");
const root = resolve(cwd, "..", "..");

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must name the image to test`);
  return value;
}

/**
 * Starts the demo's Compose stack from already built images, runs the browser journey against it, and checks that no
 * synthetic secret reached the store's logs or its static files.
 */
async function run(): Promise<void> {
  resolveProfile(process.env);
  const seed = newSeed();
  const values = sentinels(seed);
  const port = await selectPort();
  const synthetic = () => randomBytes(18).toString("hex");
  const project = "pagaqr-demo-e2e-" + randomBytes(4).toString("hex");
  const stackEnv: Record<string, string> = {
    PAGAQR_STACK_PROJECT: project,
    PAGAQR_STACK_DEMO_IMAGE: required("PAGAQR_COMPOSE_DEMO_IMAGE"),
    PAGAQR_STACK_DEMO_PREPARE_IMAGE: required("PAGAQR_COMPOSE_PREPARE_IMAGE"),
    PAGAQR_STACK_MOCK_IMAGE: required("PAGAQR_COMPOSE_PEY_IMAGE"),
    PAGAQR_STACK_DEMO_PORT: String(port),
    PAGAQR_STACK_MERCHANT: MERCHANT,
    PAGAQR_STACK_DB_PASSWORD: "owner-" + synthetic(),
    PAGAQR_STACK_APP_PASSWORD: "app-" + synthetic(),
    PAGAQR_STACK_CONTROL_TOKEN: "control-" + synthetic(),
    PAGAQR_STACK_PEY_API_KEY: values.apiKey,
    PAGAQR_STACK_PEY_KEY_ID: values.apiKeyId,
    PAGAQR_STACK_CLABE: values.clabe,
    PAGAQR_STACK_WEBHOOK_SECRET: values.webhookSecret,
    PAGAQR_STACK_PHONE_KEY: values.phoneKey,
    PAGAQR_STACK_CRON_SECRET: values.cron,
  };
  const env = { ...process.env, ...stackEnv };
  const compose = (...args: string[]) =>
    execFileSync("docker", ["compose", "-p", project, "-f", "compose.yaml", ...args], {
      cwd: root,
      env,
      encoding: "utf8",
      windowsHide: true,
      timeout: 240_000,
      maxBuffer: 32 * 1024 * 1024,
    }).trim();
  const profiles = ["--profile", "demo", "--profile", "demo-sandbox"];
  const scratch = await mkdtemp(join(tmpdir(), "pagaqr-compose-browser-"));
  try {
    compose(...profiles, "up", "-d", "--no-build", "--wait", "--wait-timeout", "120");
    const controlPort = /^127\.0\.0\.1:(\d+)$/.exec(compose("port", "demo-pey", "3002"))?.[1];
    if (!controlPort) throw new Error("The simulator controls are not bound to loopback");
    const file = join(scratch, "result.json");
    const playwright = createRequire(import.meta.url).resolve("@playwright/test/cli");
    const browser = spawn(
      process.execPath,
      [playwright, "test", "--config", "playwright.compose.config.ts", ...process.argv.slice(2)],
      {
        cwd,
        stdio: "inherit",
        windowsHide: true,
        env: {
          ...env,
          PAGAQR_E2E_RUN: seed,
          PAGAQR_COMPOSE_URL: `http://127.0.0.1:${String(port)}`,
          PAGAQR_COMPOSE_CONTROL: `http://127.0.0.1:${controlPort}`,
          PAGAQR_E2E_RESULT_FILE: file,
        },
      },
    );
    const [code] = (await once(browser, "exit")) as [number | null];
    process.exitCode = code ?? 1;
    if (code !== 0) return;
    verifyBrowserRun(JSON.parse(await readFile(file, "utf8")), false);
    const report = JSON.parse(await readFile(file, "utf8")) as { cases: string[] };
    if ([...report.cases].sort().join("\n") !== [...inventory].sort().join("\n") && process.argv.length <= 2)
      throw new Error("The Compose browser inventory does not match the cases that ran");

    // The store's own output and the files it serves, as the container has them.
    const secrets: Record<string, string | undefined> = {
      ...values,
      ownerPassword: stackEnv["PAGAQR_STACK_DB_PASSWORD"],
      appPassword: stackEnv["PAGAQR_STACK_APP_PASSWORD"],
      controlToken: stackEnv["PAGAQR_STACK_CONTROL_TOKEN"],
    };
    const surfaces: [string, Buffer][] = [["logs", Buffer.from(compose("logs", "demo", "demo-prepare"))]];
    const container = compose("ps", "-q", "demo");
    execFileSync("docker", ["cp", `${container}:/app/apps/demo/.next/static`, join(scratch, "static")]);
    for (const entry of await readdir(join(scratch, "static"), { withFileTypes: true, recursive: true }))
      if (entry.isFile()) surfaces.push(["static", await readFile(join(entry.parentPath, entry.name))]);
    const found = new Set<string>();
    for (const [surface, bytes] of surfaces)
      for (const [label, value] of Object.entries(secrets))
        if (value && value.length >= 8 && !/^\d+$/.test(value) && bytes.includes(value))
          found.add(`${surface}: ${label}`);
    if (found.size > 0) throw new Error("Synthetic secrets reached " + [...found].join(", "));
  } finally {
    try {
      compose(...profiles, "down", "--volumes", "--timeout", "10");
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }
}

void run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "The Compose browser tests could not run");
  process.exitCode = 1;
});
