import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createPostgresPersistence, migrate } from "@pagaqr/postgres";
import { centavos, createSafeLogger, systemClock } from "pagaqr";
import type { OrderId, OrderSnapshot } from "pagaqr";
import { createPagaqr } from "pagaqr/app";
import { createFetchRoutes, createNoticeRoute, createNoticeVerifier } from "pagaqr/fetch";
import { createPeyGateway, PEY_PROFILE } from "pagaqr/pey";
import { Pool } from "pg";

const ORDER = "ord_compose_fixture_0000000000";
const ORDERS = new Set(
  Array.from({ length: 13 }, (_, index) => "ord_compose_fixture_" + String(index).padStart(10, "0")),
);
const PEY = "http://pey:3001";
const STORE_ORIGIN = "http://shop:3000";
const APPROVED_CLABE = "000000000000000000";

function respond(response: ServerResponse, status: number, json: unknown): void {
  response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  response.end(JSON.stringify(json));
}

async function readBody(request: IncomingMessage): Promise<Buffer | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    size += chunk.byteLength;
    if (size > 65_536) return undefined;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function main(): Promise<void> {
  const baseUrl = process.env["PEY_TEST_URL"];
  const apiKey = process.env["PEY_TEST_API_KEY"];
  const secret = process.env["PEY_TEST_WEBHOOK_SECRET"];
  const bankAccountId = process.env["PEY_TEST_BANK_ACCOUNT_ID"];
  const apiKeyId = process.env["PEY_TEST_KEY_ID"];
  const databasePassword = process.env["PGPASSWORD"];
  if (
    baseUrl !== PEY ||
    !apiKey ||
    !secret ||
    !apiKeyId ||
    !bankAccountId ||
    !databasePassword ||
    process.env["PGHOST"] !== "postgres" ||
    process.env["PGDATABASE"] !== "pagaqr_test" ||
    process.env["PGUSER"] !== "pagaqr" ||
    process.env["PGPORT"] !== "5432"
  ) {
    process.stderr.write("Synthetic shop requires its Compose database and pey endpoint\n");
    process.exitCode = 1;
    return;
  }
  const total = centavos(15000);
  if (!total.ok) throw new Error("Invalid fixture total");
  const snapshot = (orderId: OrderId): OrderSnapshot | undefined =>
    ORDERS.has(orderId) ? { orderId, version: 1, total: total.value, cancelled: false } : undefined;
  const pool = new Pool({
    host: "postgres",
    port: 5432,
    user: "pagaqr",
    database: "pagaqr_test",
    password: databasePassword,
    connectionTimeoutMillis: 3000,
    max: 2,
  });
  pool.on("error", () => {
    process.stderr.write("Synthetic shop database is unavailable\n");
  });
  const logger = createSafeLogger(() => undefined);
  let pagaqr: Awaited<ReturnType<typeof createPagaqr>>;
  try {
    await migrate(pool);
    pagaqr = await createPagaqr({
      config: {
        environment: "test",
        gatewayBaseUrl: baseUrl,
        bankAccountId,
        approvedClabe: APPROVED_CLABE,
        webhookSecrets: [secret],
        pushExpirationSeconds: 600,
        qrExpirationSeconds: 600,
      },
      startup: {
        apiKey,
        profile: {
          ...PEY_PROFILE,
          officialBaseUrl: "https://api.pey.mx",
          testClabes: [APPROVED_CLABE],
          testWebhookSecrets: [secret],
        },
      },
      logger,
      verifyNotice: createNoticeVerifier([secret]),
      gateway: createPeyGateway({
        baseUrl,
        apiKey,
        bankAccountId,
        fetch: (input, init) =>
          fetch(input, { ...init, redirect: "error", signal: AbortSignal.timeout(3000) }),
      }),
      persistence: createPostgresPersistence(pool),
      orders: { getOrderSnapshot: (id) => Promise.resolve(snapshot(id)) },
      store: { apiKeyId, bankAccountId },
      clock: systemClock,
      phoneKeySecret: "synthetic-shop-phone-key-fixture-v1",
    });
  } catch (cause) {
    await pool.end();
    throw cause;
  }
  const routes = createFetchRoutes(pagaqr, {
    logger,
    storeOrigin: STORE_ORIGIN,
    authorizeOrderAccess: (_request, id) => (ORDERS.has(id) ? { sessionId: "synthetic" } : false),
  });
  const notice = createNoticeRoute(pagaqr);

  async function route(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (request.method === "GET" && request.url === "/health") {
      await pool.query("SELECT 1");
      respond(response, 200, { status: "ready" });
      return;
    }
    if (request.url === "/checkout" || request.url === "/webhook") {
      const method = request.method ?? "GET";
      const headers = new Headers();
      for (const [key, value] of Object.entries(request.headers)) {
        if (typeof value === "string") headers.set(key, value);
      }
      const body = method === "POST" ? await readBody(request) : undefined;
      if (method === "POST" && body === undefined) {
        response.setHeader("connection", "close");
        respond(response, 413, { code: "body_too_large" });
        return;
      }
      const fetchRequest = new Request(STORE_ORIGIN + request.url, {
        method,
        headers,
        ...(body === undefined ? {} : { body: new Uint8Array(body) }),
      });
      const result = await (request.url === "/checkout" ? routes.charge(fetchRequest) : notice(fetchRequest));
      response.writeHead(result.status, Object.fromEntries(result.headers));
      response.end(Buffer.from(await result.arrayBuffer()));
      return;
    }
    if (request.method === "GET" && request.url === "/order") {
      const { rows } = await pool.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM pagaqr_confirmations WHERE order_id=$1",
        [ORDER],
      );
      respond(response, 200, { confirmations: rows[0]?.count ?? 0 });
      return;
    }
    respond(response, 404, { code: "unknown_route" });
  }

  const server = createServer((request, response) => {
    void route(request, response).catch(() => respond(response, 503, { code: "fixture_unavailable" }));
  });
  server.listen(3000, "0.0.0.0");
  function close(): void {
    server.close(() => {
      void pool.end().catch(() => {
        process.exitCode = 1;
      });
    });
  }
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
}

void main().catch(() => {
  process.stderr.write("Synthetic shop could not initialize its SDK or database\n");
  process.exitCode = 1;
});
