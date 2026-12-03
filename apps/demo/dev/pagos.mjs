// The store with payments and without pey: the pey simulator, a development database and `next dev` wired together.
// Usage: `pnpm -C apps/demo dev:pagos`, then pay the latest charge with `curl -X POST http://127.0.0.1:3002/pay-latest`.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { startPeyMock } from "@pagaqr/check/pey-mock";
import pg from "pg";

const STORE = "http://localhost:3000";
const ADMIN_URL =
  process.env["PAGAQR_DEV_ADMIN_URL"] ?? "postgres://pagaqr:pagaqr-test@127.0.0.1:55432/pagaqr_test";
const DATABASE = "pagaqr_demo";
// The simulator's approved account: only ever valid against the simulator.
const SIMULATOR_CLABE = "000000000000000000";

async function developmentDatabase() {
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  try {
    const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [DATABASE]);
    if (!rowCount) await admin.query(`CREATE DATABASE ${DATABASE}`);
  } finally {
    await admin.end();
  }
  const url = new URL(ADMIN_URL);
  url.pathname = `/${DATABASE}`;
  return url.href;
}

async function main() {
  const databaseUrl = await developmentDatabase();
  const pey = await startPeyMock({
    port: 3001,
    webhookUrl: `${STORE}/api/pagaqr/webhooks/pey`,
    allowWebhookReceiver: (url) => url.origin === STORE,
  });
  // A local control to pay a charge as the buyer's bank would, and deliver its signed notice.
  const control = createServer((request, response) => {
    if (request.method !== "POST" || request.url !== "/pay-latest") {
      response.writeHead(404).end();
      return;
    }
    const latest = pey.creations().at(-1);
    if (!latest) {
      response.writeHead(409, { "content-type": "application/json" }).end('{"error":"no_charge"}');
      return;
    }
    const { transactionId } = pey.pay(latest.id);
    void pey
      .deliverWebhook(transactionId, 5000)
      .then(({ status }) =>
        response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ status })),
      )
      .catch(() => response.writeHead(502).end());
  });
  control.listen(3002, "127.0.0.1");
  const store = spawn("next", ["dev"], {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      PAGAQR_ENVIRONMENT: "test",
      PEY_BASE_URL: pey.baseUrl,
      PEY_API_KEY: pey.apiKey,
      PEY_API_KEY_ID: pey.apiKeyId,
      PEY_BANK_ACCOUNT_ID: pey.bankAccountId,
      PEY_APPROVED_CLABE: SIMULATOR_CLABE,
      PEY_WEBHOOK_SECRETS: pey.webhookSecret,
      PAGAQR_PHONE_KEY_SECRET: "development-only-phone-key-secret-0123456789",
      PAGAQR_STORE_ORIGIN: STORE,
      PAGAQR_MERCHANT_NAME: "Origen Café S.A. de C.V. (simulador)",
      CRON_SECRET: "development-only-cron-secret-0123456789abcdef",
    },
  });
  const close = () => {
    store.kill();
    control.close();
    void pey.close();
  };
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
  store.once("exit", (code) => {
    control.close();
    void pey.close();
    process.exitCode = code ?? 0;
  });
}

void main().catch((cause) => {
  process.stderr.write(`The payments development store could not start: ${String(cause)}\n`);
  process.exitCode = 1;
});
