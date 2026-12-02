import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createPostgresPersistence, migrate } from "@pagaqr/postgres";
import { createSafeLogger, centavos } from "pagaqr";
import type { OrderId, OrderSnapshot } from "pagaqr";
import { createNoticeHandler } from "pagaqr/app";
import { createNoticeVerifier } from "pagaqr/fetch";
import { createPeyGateway } from "pagaqr/pey";
import { Pool } from "pg";

const ORDER = "ord_compose_fixture_0000000000" as OrderId;
const PEY = "http://pey:3001";

function respond(response: ServerResponse, status: number, json: unknown): void {
  response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  response.end(JSON.stringify(json));
}

async function readNotice(request: IncomingMessage): Promise<Buffer | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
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
  const snapshot: OrderSnapshot = { orderId: ORDER, version: 1, total: total.value, cancelled: false };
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
  try {
    await migrate(pool);
  } catch (cause) {
    await pool.end();
    throw cause;
  }
  const persistence = createPostgresPersistence(pool);
  const gateway = createPeyGateway({
    baseUrl,
    apiKey,
    bankAccountId,
    fetch: (input, init) => fetch(input, { ...init, redirect: "error", signal: AbortSignal.timeout(3000) }),
  });
  const notice = createNoticeHandler({
    logger: createSafeLogger(() => undefined),
    verifyNotice: createNoticeVerifier([secret]),
    gateway,
    persistence,
    orders: { getOrderSnapshot: (id) => Promise.resolve(id === ORDER ? snapshot : undefined) },
    store: { apiKeyId, bankAccountId },
    clock: { now: () => new Date() },
  });

  async function route(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (request.method === "GET" && request.url === "/health") {
      await pool.query("SELECT 1");
      respond(response, 200, { status: "ready" });
      return;
    }
    if (request.method === "POST" && request.url === "/checkout") {
      const now = new Date();
      const reserved = await persistence.reserveCharge({
        snapshot,
        channel: "qr",
        now,
        expiresAt: new Date(now.getTime() + 600_000),
      });
      if (!reserved.reserved) {
        respond(response, 409, { code: "charge_already_reserved" });
        return;
      }
      const charge = await gateway.createQrCharge({
        amount: snapshot.total,
        reference: "1",
        expiresInSeconds: 600,
      });
      if (charge.kind !== "created") {
        respond(response, 503, { code: "synthetic_pey_unavailable" });
        return;
      }
      await persistence.recordChargeIssued({
        attemptId: reserved.attempt.attemptId,
        chargeId: charge.chargeId,
      });
      respond(response, 201, { chargeId: charge.chargeId });
      return;
    }
    if (request.method === "POST" && request.url === "/webhook") {
      const rawBody = await readNotice(request);
      if (!rawBody) {
        respond(response, 413, { code: "notice_too_large" });
        return;
      }
      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(request.headers)) {
        if (typeof value === "string") headers[key] = value;
      }
      const result = await notice({ rawBody, headers });
      respond(response, result.status, { status: result.status });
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
  process.stderr.write("Synthetic shop could not initialize its database\n");
  process.exitCode = 1;
});
