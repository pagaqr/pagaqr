import { createHash, createHmac } from "node:crypto";
import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import {
  centavosSinValidar,
  createSafeLogger,
  type OrderId,
  type OrderSnapshot,
  type SafeLogEntry,
} from "pagaqr";
import { createNoticeHandler, type NoticeHandlerDeps } from "pagaqr/app";
import { createNoticeVerifier } from "pagaqr/fetch";
import { createPeyGateway } from "pagaqr/pey";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresPersistence, migrate } from "../../src/index.js";

// How the notice handler answers so that pey never retries without end: what reaches the
// persistence, what is recorded and which events come out.

const ORDER = "ord_notice_answers_00000" as OrderId;

let db: IsolatedDatabase;
let mock: PeyMock;
beforeEach(async () => {
  db = await isolatedDatabase();
  await migrate(db.pool);
  mock = await startPeyMock();
});
afterEach(async () => {
  await mock.close();
  await db.dispose();
});

/** A Standard Webhooks signature, written here from the specification rather than with the library. */
function sign(secret: string, id: string, body: string) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const signature = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
  return { "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": `v1,${signature}` };
}

const digest = (id: string) => createHash("sha256").update(id).digest("hex");

async function arrange() {
  const persistence = createPostgresPersistence(db.pool);
  const calls: string[] = [];
  const counted = new Proxy(persistence, {
    get(target, key, receiver) {
      const value: unknown = Reflect.get(target, key, receiver);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        calls.push(String(key));
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
  const logged: SafeLogEntry[] = [];
  const logger = createSafeLogger((entry) => logged.push(entry));
  const gateway = createPeyGateway({
    baseUrl: mock.baseUrl,
    apiKey: mock.apiKey,
    bankAccountId: mock.bankAccountId,
  });
  const snapshot: OrderSnapshot = {
    orderId: ORDER,
    version: 1,
    total: centavosSinValidar(15000),
    cancelled: false,
  };
  const reserved = await persistence.reserveCharge({
    snapshot,
    channel: "qr",
    expiresAt: new Date(Date.now() + 600_000),
    now: new Date(),
  });
  if (!reserved.reserved) throw new Error("not reserved");
  const charge = await gateway.createQrCharge({
    amount: centavosSinValidar(15000),
    reference: "1",
    expiresInSeconds: 600,
  });
  if (charge.kind !== "created") throw new Error("charge not created");
  await persistence.recordChargeIssued({ attemptId: reserved.attempt.attemptId, chargeId: charge.chargeId });
  const handlerOptions: NoticeHandlerDeps = {
    verifyNotice: createNoticeVerifier([mock.webhookSecret]),
    gateway,
    persistence: counted,
    orders: { getOrderSnapshot: (id) => Promise.resolve(id === ORDER ? snapshot : undefined) },
    store: { bankAccountId: mock.bankAccountId, apiKeyId: mock.apiKeyId },
    clock: { now: () => new Date() },
    logger,
  };
  const handler = createNoticeHandler(handlerOptions);
  const send = (body: string, headers: Readonly<Record<string, string>>) =>
    handler({ rawBody: new TextEncoder().encode(body), headers });
  return { send, calls, logged, chargeId: charge.chargeId, handlerOptions };
}

const recorded = async () =>
  (
    await db.pool.query<{ event_id: string }>("SELECT event_id FROM pagaqr_events ORDER BY event_id")
  ).rows.map((row) => row.event_id);

const UNKNOWN = JSON.stringify({ type: "codi.qr.refund_issued", transactionId: "tx-unknown" });

test("verifies the signature over the raw bytes and answers without endless retries", async () => {
  const { send, chargeId } = await arrange();
  const { transactionId } = mock.pay(chargeId);
  const paid = await mock.prepareWebhook(transactionId);
  expect(await send(`${paid.body} `, paid.headers)).toEqual({ status: 401 });
  expect(await send("x".repeat(65_537), paid.headers)).toEqual({ status: 413 });
  expect(await send(UNKNOWN, sign(mock.webhookSecret, "msg_unknown", UNKNOWN))).toEqual({ status: 200 });
  expect(await send(paid.body, paid.headers)).toMatchObject({ status: 200, decision: { kind: "confirm" } });
  expect(await recorded()).toEqual([paid.headers["webhook-id"], "msg_unknown"].sort());
});

test("rejects a bad signature without touching the persistence and logs a security event", async () => {
  const { send, calls, logged, chargeId } = await arrange();
  const { transactionId } = mock.pay(chargeId);
  const paid = await mock.prepareWebhook(transactionId);
  calls.length = 0;
  expect(await send(`${paid.body} `, paid.headers)).toEqual({ status: 401 });
  expect(calls).toEqual([]);
  expect(logged.map(({ event, fields }) => ({ event, fields }))).toEqual([
    { event: "notice_signature_invalid", fields: {} },
  ]);
});

test("refuses an oversized notice before touching anything", async () => {
  const { send, calls, logged } = await arrange();
  calls.length = 0;
  const big = "x".repeat(65_537);
  expect(await send(big, sign(mock.webhookSecret, "msg_big", big))).toEqual({ status: 413 });
  expect(calls).toEqual([]);
  expect(logged.map(({ event, fields }) => ({ event, fields }))).toEqual([
    { event: "notice_too_large", fields: {} },
  ]);
});

test("records an authentic notice it cannot settle and answers 200", async () => {
  const { send, calls, logged } = await arrange();
  calls.length = 0;
  const headers = sign(mock.webhookSecret, "msg_unknown", UNKNOWN);
  expect(await send(UNKNOWN, headers)).toEqual({ status: 200 });
  expect(await send(UNKNOWN, headers)).toEqual({ status: 200 });
  expect(await recorded()).toEqual(["msg_unknown"]);
  expect(calls).toEqual(["recordNoticeReceipt", "recordNotice", "recordNoticeReceipt", "recordNotice"]);
  expect(logged.map(({ event, fields }) => ({ event, fields }))).toEqual([
    { event: "notice_authenticated", fields: {} },
    { event: "notice_unrecognized", fields: { eventIdHash: digest("msg_unknown") } },
    { event: "notice_authenticated", fields: {} },
    { event: "notice_unrecognized", fields: { eventIdHash: digest("msg_unknown") } },
  ]);
  const attempts = await db.pool.query<{ state: string }>("SELECT state FROM pagaqr_attempts");
  expect(attempts.rows).toEqual([{ state: "charge_issued" }]);
});

test("records a notice for a charge this store does not know and answers 200", async () => {
  const { send, logged } = await arrange();
  const foreign = JSON.stringify({
    type: "codi.qr.payment_received",
    transactionId: "tx-foreign",
    codiQrId: "qr-foreign",
    apiKeyId: mock.apiKeyId,
    bankAccountId: mock.bankAccountId,
    amount: 150,
  });
  expect(await send(foreign, sign(mock.webhookSecret, "msg_foreign", foreign))).toEqual({ status: 200 });
  expect(await recorded()).toEqual(["msg_foreign"]);
  // The money that arrived is kept as an incident, and the store hears about it.
  expect(logged.map(({ event, fields }) => ({ event, fields }))).toEqual([
    { event: "notice_authenticated", fields: {} },
    { event: "notice_unmatched", fields: { eventIdHash: digest("msg_foreign") } },
    { event: "payment_incident", fields: { reason: "unknown_attempt" } },
  ]);
});

test("keeps the validated logger when notice handler options change", async () => {
  const { send, logged, handlerOptions } = await arrange();
  const event = vi.fn();
  Object.assign(handlerOptions, { logger: { event } });
  const id = "msg-bound-logger";
  expect(await send(UNKNOWN, sign(mock.webhookSecret, id, UNKNOWN))).toEqual({ status: 200 });
  expect(event).not.toHaveBeenCalled();
  expect(logged.map(({ event, fields }) => ({ event, fields }))).toEqual([
    { event: "notice_authenticated", fields: {} },
    { event: "notice_unrecognized", fields: { eventIdHash: digest(id) } },
  ]);
});

test("keeps signature authentication observable when the receipt cannot be stored", async () => {
  const { handlerOptions, logged, chargeId } = await arrange();
  const body = (await mock.prepareWebhook(mock.pay(chargeId).transactionId)).body;
  const trap = "synthetic storage failure detail";
  const recordNoticeReceipt = vi.fn().mockRejectedValue(new Error(trap));
  const handle = createNoticeHandler({
    ...handlerOptions,
    persistence: { ...handlerOptions.persistence, recordNoticeReceipt },
  });
  const headers = sign(mock.webhookSecret, "fixture-storage-failure", body);
  const response = await handle({ rawBody: new TextEncoder().encode(body), headers });
  expect(response).toEqual({ status: 503 });
  expect(recordNoticeReceipt).toHaveBeenCalledOnce();
  expect(await recorded()).toEqual([]);
  expect(logged.map(({ event, fields }) => ({ event, fields }))).toEqual([
    { event: "notice_authenticated", fields: {} },
    { event: "sdk_error", fields: { errorName: "Error" } },
  ]);
  expect(JSON.stringify(logged)).not.toContain(trap);
});

test("deduplicates a signed notice across two tolerance windows while keeping its first receipt", async () => {
  const { chargeId, send } = await arrange();
  const transaction = mock.pay(chargeId);
  const { body } = await mock.prepareWebhook(transaction.transactionId);
  const id = "msg-retried-after-two-windows";
  const at = Date.now();
  using clock = vi.spyOn(Date, "now").mockReturnValue(at);
  const firstSignature = sign(mock.webhookSecret, id, body);

  mock.script("GET", "/transaction/" + transaction.transactionId, [{ kind: "respond", status: 404 }]);
  expect(await send(body, firstSignature)).toMatchObject({ status: 200, decision: { kind: "pending" } });
  const receipt = async () =>
    (
      await db.pool.query(
        "SELECT event_id, received_at, body_sha256 FROM pagaqr_notice_receipts ORDER BY event_id",
      )
    ).rows;
  const firstReceipt = await receipt();
  expect(firstReceipt).toEqual([{ event_id: id, received_at: expect.any(Date), body_sha256: digest(body) }]);
  expect(await recorded()).toEqual([]);

  clock.mockReturnValue(at + 600_000);
  expect(await send(body, firstSignature)).toEqual({ status: 401 });
  const fresh = sign(mock.webhookSecret, id, body);
  expect(await send(body, fresh)).toMatchObject({ status: 200, decision: { kind: "confirm" } });
  expect(await send(body, fresh)).toEqual({ status: 200 });
  expect(await recorded()).toEqual([id]);
  expect(await receipt()).toEqual(firstReceipt);
  expect((await db.pool.query("SELECT transaction_id FROM pagaqr_confirmations")).rows).toEqual([
    { transaction_id: transaction.transactionId },
  ]);
});

test("waits for durable queue admission and retries pending settlement without duplicating it", async () => {
  const { handlerOptions, chargeId } = await arrange();
  const queued = Reflect.get(await import("pagaqr/app"), "createQueuedNoticeHandler") as (
    options: NoticeHandlerDeps,
    queue: { enqueue(work: unknown): Promise<"durable" | "full"> },
  ) => {
    receive(input: Parameters<ReturnType<typeof createNoticeHandler>>[0]): Promise<unknown>;
    process(input: unknown): Promise<"complete" | "retry">;
  };
  expect(queued).toBeTypeOf("function");
  const paid = mock.pay(chargeId);
  const notice = await mock.prepareWebhook(paid.transactionId);
  const admitted = Promise.withResolvers<unknown>();
  const resume = Promise.withResolvers<void>();
  let full = true;
  await db.pool.query("CREATE TABLE fixture_queue (work jsonb NOT NULL)");
  const marker = "fixture-unnecessary-private-value";
  const original = handlerOptions.gateway;
  const { receive, process } = queued(
    {
      ...handlerOptions,
      gateway: {
        ...original,
        parseNotice(body) {
          const parsed = original.parseNotice(body);
          return parsed ? { ...parsed, fixture: marker } : parsed;
        },
      },
    },
    {
      async enqueue(work) {
        if (full) return "full";
        admitted.resolve(work);
        await resume.promise;
        await db.pool.query("INSERT INTO fixture_queue (work) VALUES ($1)", [JSON.stringify(work)]);
        return "durable";
      },
    },
  );
  const request = { rawBody: new TextEncoder().encode(notice.body), headers: notice.headers };
  expect(await receive(request)).toEqual({ status: 503 });
  expect(await recorded()).toEqual([]);

  full = false;
  let returned = false;
  const receipt = receive(request).then((response) => {
    returned = true;
    return response;
  });
  try {
    const payload = await Promise.race([receipt.then(() => undefined), admitted.promise]);
    expect(payload).toBeDefined();
    expect(returned).toBe(false);
    expect(JSON.stringify(payload)).not.toContain(notice.body);
    expect(JSON.stringify(payload)).not.toContain(mock.webhookSecret);
    expect(JSON.stringify(payload)).not.toContain(marker);
  } finally {
    resume.resolve();
  }
  expect(await receipt).toEqual({ status: 200 });
  expect(await recorded()).toEqual([]);

  const { rows } = await db.pool.query("SELECT work FROM fixture_queue");
  expect(rows).toHaveLength(1);
  const work = rows[0]?.work;
  mock.script("GET", "/transaction/" + paid.transactionId, [{ kind: "respond", status: 404 }]);
  expect(await process(work)).toBe("retry");
  expect(await recorded()).toEqual([]);
  expect(await process(work)).toBe("complete");
  expect(await process(work)).toBe("complete");
  expect(await recorded()).toEqual([notice.headers["webhook-id"]]);
  expect((await db.pool.query("SELECT transaction_id FROM pagaqr_confirmations")).rows).toEqual([
    { transaction_id: paid.transactionId },
  ]);
});
