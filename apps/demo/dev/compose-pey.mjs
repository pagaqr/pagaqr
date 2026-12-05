// The pey simulator for the demo's Compose stack. It answers the store's charges on 3001 and, on 3002, takes the
// test controls (with the synthetic control token): list the charges, pay one, deliver its signed notice, or
// deliver it with a signature that does not verify.
import { createServer } from "node:http";
import { startPeyMock } from "@pagaqr/check/pey-mock";

const RECEIVER = "http://demo:3000/api/pagaqr/webhooks/pey";

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(name);
  return value;
}

function reply(response, status, body) {
  response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}

async function main() {
  const token = required("PEY_TEST_CONTROL_TOKEN");
  const mock = await startPeyMock({
    host: "0.0.0.0",
    port: 3001,
    webhookUrl: required("PEY_TEST_RECEIVER"),
    allowWebhookReceiver: (url) => url.href === RECEIVER,
    credentials: {
      apiKey: required("PEY_TEST_API_KEY"),
      apiKeyId: required("PEY_TEST_KEY_ID"),
      webhookSecret: required("PEY_TEST_WEBHOOK_SECRET"),
    },
  });
  mock.prepareAccount(required("PEY_TEST_BANK_ACCOUNT_ID"), { clabe: required("PEY_TEST_CLABE") });

  async function tampered(transactionId) {
    const { headers, body } = await mock.prepareWebhook(transactionId);
    const signature = headers["webhook-signature"].replace(
      /,(.)/,
      (_, first) => "," + (first === "A" ? "B" : "A"),
    );
    const result = await fetch(RECEIVER, {
      method: "POST",
      headers: { ...headers, "webhook-signature": signature },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    await result.body?.cancel();
    return result.status;
  }

  async function control(request, response) {
    const path = request.url ?? "";
    if (request.method === "GET" && path === "/creations") return reply(response, 200, mock.creations());
    if (request.method !== "POST") return reply(response, 404, {});
    const pay = /^\/pay\/([0-9a-f]{10})$/.exec(path)?.[1];
    if (pay) return reply(response, 200, mock.pay(pay));
    const deliver = /^\/deliver\/([0-9A-Za-z_-]{1,64})$/.exec(path)?.[1];
    if (deliver) return reply(response, 200, { status: (await mock.deliverWebhook(deliver, 5_000)).status });
    const forged = /^\/deliver-forged\/([0-9A-Za-z_-]{1,64})$/.exec(path)?.[1];
    if (forged) return reply(response, 200, { status: await tampered(forged) });
    return reply(response, 404, {});
  }

  const server = createServer((request, response) => {
    if (request.method === "GET" && request.url === "/health") {
      response.writeHead(204).end();
      return;
    }
    if (request.headers.authorization !== "Bearer " + token) {
      response.writeHead(401).end();
      return;
    }
    control(request, response).catch(() => {
      if (!response.headersSent) response.writeHead(503).end();
    });
  });
  server.listen(3002, "0.0.0.0");
  function close() {
    server.close();
    void mock.close().catch(() => {
      process.exitCode = 1;
    });
  }
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
}

void main().catch(() => {
  process.stderr.write("Synthetic pey configuration rejected\n");
  process.exitCode = 1;
});
