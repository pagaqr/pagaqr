import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import { centavosSinValidar, createSafeLogger, type OrderId, type OrderSnapshot } from "pagaqr";
import { createPagaqr, type CreatePagaqrDeps } from "pagaqr/app";
import pg from "pg";
import { createNoticeRoute, createNoticeVerifier } from "pagaqr/fetch";
import { createPeyGateway } from "pagaqr/pey";
import { afterEach, beforeEach, expect, test } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresPersistence, migrate } from "../../src/index.js";
import { fixtureStartup, MOCK_APPROVED_CLABE } from "./support/startup.js";

// End to end, over real HTTP: the simulator delivers its signed notices to a Node server that runs
// the store's notice route, against Postgres. Whatever happens at once, an order is charged and
// confirmed once.

const SECRET = "a-store-secret-that-is-long-enough-1234";
const ORDER = "ord-e2e" as OrderId;
const snapshot: OrderSnapshot = {
  orderId: ORDER,
  version: 1,
  total: centavosSinValidar(15000),
  cancelled: false,
};

let db: IsolatedDatabase;
// The adapter gets its own pool: the barrier and the lock probe must never starve it.
let appPool: pg.Pool;
let mock: PeyMock;
let server: Server;
let route: ((request: Request) => Promise<Response>) | undefined;
let noticeUrl: string;

/** A Node HTTP server that hands each request, bytes untouched, to the current Fetch route. */
function serve(): Promise<string> {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (typeof value === "string") headers.set(name, value);
      }
      const request = new Request(`http://127.0.0.1${req.url ?? "/"}`, {
        method: req.method ?? "GET",
        headers,
        ...(req.method === "POST" ? { body: Buffer.concat(chunks) } : {}),
      });
      void (route ? route(request) : Promise.resolve(new Response(null, { status: 503 }))).then(
        async (response) => {
          res.writeHead(response.status, Object.fromEntries(response.headers));
          res.end(Buffer.from(await response.arrayBuffer()));
        },
      );
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}/notice`);
    });
  });
}

beforeEach(async () => {
  db = await isolatedDatabase();
  await migrate(db.pool);
  appPool = new pg.Pool({ connectionString: db.url, max: 8 });
  noticeUrl = await serve();
  mock = await startPeyMock({ webhookUrl: noticeUrl });
});
afterEach(async () => {
  route = undefined;
  await mock.close();
  await new Promise((resolve) => server.close(resolve));
  await appPool.end();
  await db.dispose();
});

const silent = createSafeLogger(() => undefined);

async function arrange(options: { timeoutMs?: number; clock?: { now: () => Date } } = {}) {
  const deps: CreatePagaqrDeps = {
    startup: fixtureStartup(mock),
    config: {
      environment: "test",
      gatewayBaseUrl: mock.baseUrl,
      webhookSecrets: [mock.webhookSecret],
      bankAccountId: mock.bankAccountId,
      approvedClabe: MOCK_APPROVED_CLABE,
      pushExpirationSeconds: 600,
      qrExpirationSeconds: 600,
    },
    verifyNotice: createNoticeVerifier([mock.webhookSecret]),
    gateway: createPeyGateway({
      baseUrl: mock.baseUrl,
      apiKey: mock.apiKey,
      bankAccountId: mock.bankAccountId,
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    }),
    persistence: createPostgresPersistence(appPool),
    orders: { getOrderSnapshot: (id) => Promise.resolve(id === ORDER ? snapshot : undefined) },
    store: { bankAccountId: mock.bankAccountId, apiKeyId: mock.apiKeyId },
    clock: options.clock ?? { now: () => new Date() },
    logger: silent,
    phoneKeySecret: SECRET,
  };
  const pagaqr = await createPagaqr(deps);
  route = createNoticeRoute(pagaqr);
  return { pagaqr, deps };
}

const count = async (sql: string) => (await db.pool.query<{ n: number }>(sql)).rows[0]?.n;

async function chargedAndPaid(pagaqr: Awaited<ReturnType<typeof createPagaqr>>) {
  expect(await pagaqr.startCharge({ orderId: ORDER, channel: "qr" })).toMatchObject({ kind: "qr" });
  const row = await db.pool.query<{ charge_id: string; attempt_id: string }>(
    "SELECT charge_id, attempt_id FROM pagaqr_attempts",
  );
  const chargeId = row.rows[0]?.charge_id ?? "";
  return { chargeId, attemptId: row.rows[0]?.attempt_id ?? "", ...mock.pay(chargeId) };
}

/** Whether `n` sessions of this database come to be blocked on a lock within a few seconds. */
async function waitingOnLocks(n: number): Promise<boolean> {
  const deadline = Date.now() + 5_000;
  for (;;) {
    const result = await db.pool.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
    );
    if ((result.rows[0]?.n ?? 0) >= n) return true;
    if (Date.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

test("confirms once when notice, redelivery and reconciler race", async () => {
  const { pagaqr } = await arrange();
  const { attemptId, transactionId } = await chargedAndPaid(pagaqr);
  // A barrier holds the attempt's row: every path reaches the database and waits there.
  const barrier = await db.pool.connect();
  await barrier.query("BEGIN");
  await barrier.query("SELECT 1 FROM pagaqr_attempts WHERE attempt_id = $1 FOR UPDATE", [attemptId]);
  const notice = mock.deliverWebhook(transactionId, 15_000);
  expect(await waitingOnLocks(1)).toBe(true);
  const redelivery = mock.deliverWebhook(transactionId, 15_000);
  const reconciled = pagaqr.reconcile({});
  // Until the first decision is stored, the redelivery is not acknowledged: it waits as well.
  expect(await waitingOnLocks(3)).toBe(true);
  await barrier.query("COMMIT");
  barrier.release();
  expect((await notice).status).toBe(200);
  expect((await redelivery).status).toBe(200);
  await reconciled;
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(1);
  expect(await pagaqr.takeOrdersToFulfill(10)).toHaveLength(1);
});

test("keeps a second payment that races the first as an incident", async () => {
  const { pagaqr } = await arrange();
  const { chargeId, attemptId, transactionId: first } = await chargedAndPaid(pagaqr);
  // The same QR paid twice: two real transactions for one order.
  const second = mock.pay(chargeId).transactionId;
  const barrier = await db.pool.connect();
  await barrier.query("BEGIN");
  await barrier.query("SELECT 1 FROM pagaqr_attempts WHERE attempt_id = $1 FOR UPDATE", [attemptId]);
  // Both notices read "nothing confirmed yet" before the barrier: only the database tells them apart.
  const answers = Promise.all(
    [first, second].map(async (transactionId) => {
      const { body, headers } = await mock.prepareWebhook(transactionId);
      return pagaqr.handlePaymentNotice({ rawBody: new TextEncoder().encode(body), headers });
    }),
  );
  expect(await waitingOnLocks(2)).toBe(true);
  await barrier.query("COMMIT");
  barrier.release();
  const decisions = (await answers).map((answer) => answer.decision);
  expect(decisions.map((decision) => decision?.kind).sort()).toEqual(["confirm", "incident"]);
  expect(decisions.find((decision) => decision?.kind === "incident")).toMatchObject({
    reason: "duplicate_payment",
  });
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(1);
  expect(
    await count("SELECT count(*)::int AS n FROM pagaqr_incidents WHERE reason = 'duplicate_payment'"),
  ).toBe(1);
});

test("charges once when the creation is uncertain, the buyer retries and the notice arrives later", async () => {
  const { pagaqr } = await arrange({ timeoutMs: 200 });
  mock.script("POST", "/codi/qr", [{ kind: "hold-after-create" }]);
  expect(await pagaqr.startCharge({ orderId: ORDER, channel: "qr" })).toMatchObject({ kind: "uncertain" });
  expect(await pagaqr.startCharge({ orderId: ORDER, channel: "qr" })).toEqual({
    kind: "rejected",
    reason: "active_attempt",
  });
  expect(mock.requests().filter((r) => r.method === "POST").length).toBe(1);
  const created = mock.creations().at(-1)?.id ?? "";
  const { transactionId } = mock.pay(created);
  expect((await mock.deliverWebhook(transactionId, 15_000)).status).toBe(200);
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(1);
  expect(await pagaqr.getOrderStatus(ORDER)).toEqual({ state: "paid" });
});

test("redelivers after a 503 with the same id and confirms once", async () => {
  const { pagaqr } = await arrange();
  const { transactionId } = await chargedAndPaid(pagaqr);
  await db.pool.query(`
    CREATE SEQUENCE fail_once;
    CREATE FUNCTION fail_once() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF nextval('fail_once') = 1 THEN RAISE EXCEPTION 'storage unavailable'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER fail_once BEFORE INSERT ON pagaqr_confirmations FOR EACH ROW EXECUTE FUNCTION fail_once();
  `);
  expect((await mock.deliverWebhook(transactionId, 15_000)).status).toBe(503);
  expect((await mock.deliverWebhook(transactionId, 15_000)).status).toBe(200);
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(1);
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_events")).toBe(1);
});

/** Signs `signed` the way Standard Webhooks does, and posts `sent` with that signature. */
async function postNotice(signed: string, sent: string, id: string): Promise<number> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const key = Buffer.from(mock.webhookSecret.replace(/^whsec_/, ""), "base64");
  const signature = createHmac("sha256", key).update(`${id}.${timestamp}.${signed}`).digest("base64");
  const response = await fetch(noticeUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": `v1,${signature}`,
    },
    body: sent,
  });
  return response.status;
}

test("confirms a notice delivered over HTTP with its raw bytes", async () => {
  const { pagaqr } = await arrange();
  const { transactionId } = await chargedAndPaid(pagaqr);
  const { body, headers } = await mock.prepareWebhook(transactionId);
  // Bytes that JSON would write differently: only the exact bytes carry the signature.
  const spaced = JSON.stringify(JSON.parse(body) as unknown, null, 2);
  expect(await postNotice(spaced, body, headers["webhook-id"])).toBe(401);
  expect(await pagaqr.getOrderStatus(ORDER)).not.toEqual({ state: "paid" });
  expect(await postNotice(spaced, spaced, headers["webhook-id"])).toBe(200);
  expect(await pagaqr.getOrderStatus(ORDER)).toEqual({ state: "paid" });
  const get = await route?.(new Request("http://127.0.0.1/notice"));
  expect(get?.status).toBe(405);
});

test("reads the current attempt even when the store clock goes back", async () => {
  const { deps } = await arrange();
  const at = new Date();
  const reserve = (version: number, now: Date) =>
    deps.persistence.reserveCharge({
      snapshot: { ...snapshot, version },
      channel: "qr",
      expiresAt: new Date(now.getTime() + 600_000),
      now,
    });
  await reserve(1, at);
  const newer = await reserve(2, new Date(at.getTime() - 1));
  if (!newer.reserved) throw new Error("not reserved");
  expect(await deps.persistence.findAttempt({ orderId: ORDER })).toMatchObject({
    attemptId: newer.attempt.attemptId,
    cancelled: false,
  });
});
