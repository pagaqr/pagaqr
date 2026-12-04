import { createServer } from "node:http";
import { startPeyMock } from "@pagaqr/check/pey-mock";

const receiver = "http://shop:3000/webhook";

async function main() {
  const target = process.env["PEY_TEST_RECEIVER"];
  const token = process.env["PEY_TEST_CONTROL_TOKEN"];
  if (!target || !token) throw new Error("Missing synthetic receiver or control token");
  const mock = await startPeyMock({
    host: "0.0.0.0",
    port: 3001,
    webhookUrl: target,
    allowWebhookReceiver: (url) => url.href === receiver,
  });
  const server = createServer((request, response) => {
    if (request.method === "GET" && request.url === "/health") {
      response.writeHead(204).end();
      return;
    }
    if (request.headers.authorization !== "Bearer " + token) {
      response.writeHead(401).end();
      return;
    }
    const id = /^\/pay\/([0-9a-f]{10})$/.exec(request.url ?? "")?.[1];
    if (request.method !== "POST" || !id) {
      response.writeHead(404).end();
      return;
    }
    void (async () => {
      const { transactionId } = mock.pay(id);
      const deliveries = [];
      const durations = [];
      for (let attempt = 0; attempt < 2; attempt++) {
        const started = performance.now();
        deliveries.push((await mock.deliverWebhook(transactionId, 5000)).status);
        durations.push((performance.now() - started).toFixed(3));
      }
      response
        .writeHead(200, {
          "content-type": "application/json",
          "x-pagaqr-fixture-notice-ms": durations.join(","),
        })
        .end(JSON.stringify({ deliveries }));
    })().catch(() => response.writeHead(503).end());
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
  process.stderr.write("Synthetic pey receiver configuration rejected\n");
  process.exitCode = 1;
});
