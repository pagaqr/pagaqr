import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { isolatedDatabase } from "../../../test/setup/postgres.js";
import { resolveProfile } from "../../../test/setup/execution-profiles.js";
import { HOST, startProductionStore } from "./support/production.js";

const cwd = resolve(import.meta.dirname, "..");
const merchant = "Origen Café S.A. de C.V. (navegador)";

async function selectPort(): Promise<number> {
  const listener = createServer();
  await once(listener.listen(0, HOST), "listening");
  const address = listener.address();
  await new Promise<void>((done, fail) => listener.close((error) => (error ? fail(error) : done())));
  if (!address || typeof address === "string") throw new Error("Could not select a loopback port");
  return address.port;
}

async function run(): Promise<void> {
  resolveProfile(process.env);
  const launcher = process.env["npm_execpath"];
  if (!launcher) throw new Error("Run the demo browser tests through pnpm");
  const playwright = createRequire(import.meta.url).resolve("@playwright/test/cli");
  const database = await isolatedDatabase();
  try {
    const port = await selectPort();
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      DATABASE_URL: database.url,
      PAGAQR_ENVIRONMENT: "test",
      PAGAQR_E2E_PORT: String(port),
      PAGAQR_STORE_ORIGIN: `http://${HOST}:${port}`,
      PAGAQR_MERCHANT_NAME: merchant,
      PEY_BASE_URL: `http://${HOST}:1`,
      PEY_API_KEY: "",
      PEY_API_KEY_ID: "",
      PEY_BANK_ACCOUNT_ID: "",
      PEY_APPROVED_CLABE: "",
      PEY_WEBHOOK_SECRETS: "",
      PAGAQR_PHONE_KEY_SECRET: "",
      PAGAQR_CRON_SECRET: "",
      CRON_SECRET: "",
    };
    const io = { cwd, env, stdio: "inherit" as const, windowsHide: true };
    const buildIo = { ...io, timeout: 240_000 };
    const build = ["run", "build"];
    if (/\.[cm]?js$/i.test(launcher)) execFileSync(process.execPath, [launcher, ...build], buildIo);
    else execFileSync(launcher, build, { ...buildIo, shell: /\.cmd$/i.test(launcher) });

    const store = await startProductionStore(cwd, env, port);
    try {
      const browser = spawn(process.execPath, [playwright, "test", ...process.argv.slice(2)], io);
      const [code] = (await once(browser, "exit")) as [number | null];
      process.exitCode = code ?? 1;
    } finally {
      await store.stop();
    }
  } finally {
    await database.dispose();
  }
}

void run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "The demo browser tests could not run");
  process.exitCode = 1;
});
