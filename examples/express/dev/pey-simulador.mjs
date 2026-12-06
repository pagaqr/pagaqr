// A local pey simulator for trying the Express store without a real key: it answers charges and the account lookup on
// 127.0.0.1:3001 with synthetic credentials. Never point a production store at it.
import { startPeyMock } from "@pagaqr/check/pey-mock";

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}`);
  return value;
}

async function main() {
  const receiver = new URL("/api/pagaqr/webhooks/pey", required("PAGAQR_STORE_ORIGIN")).href;
  const mock = await startPeyMock({
    host: "127.0.0.1",
    port: 3001,
    webhookUrl: receiver,
    allowWebhookReceiver: (url) => url.href === receiver,
    credentials: {
      apiKey: required("PEY_API_KEY"),
      apiKeyId: required("PEY_API_KEY_ID"),
      webhookSecret: required("PEY_WEBHOOK_SECRETS"),
    },
  });
  mock.prepareAccount(required("PEY_BANK_ACCOUNT_ID"), { clabe: required("PEY_APPROVED_CLABE") });
  process.stdout.write("pey simulator on http://127.0.0.1:3001\n");
}

void main().catch((cause) => {
  process.stderr.write(`The simulator could not start: ${String(cause)}\n`);
  process.exitCode = 1;
});
