import { createHash, createHmac } from "node:crypto";
import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import { centavosSinValidar, createSafeLogger, type OrderId, type OrderSnapshot } from "pagaqr";
import { createPagaqr, type CreatePagaqrDeps } from "pagaqr/app";
import { createNoticeVerifier } from "pagaqr/fetch";
import { createPeyGateway } from "pagaqr/pey";
import { afterEach, beforeEach, expect, test } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import * as postgres from "../../src/index.js";
import { createPostgresPersistence, migrate } from "../../src/index.js";
import { fixtureStartup, MOCK_APPROVED_CLABE } from "./support/startup.js";

// A payment notice through the composition root: the authenticated query, the core's decision,
// one transaction and one delivery.

const PHONE = "5511110000";
const SECRET = "a-store-secret-that-is-long-enough-1234";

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

const silent = createSafeLogger(() => undefined);
const base = (overrides: Partial<OrderSnapshot> = {}): OrderSnapshot => ({
  orderId: "ord-notice" as OrderId,
  version: 1,
  total: centavosSinValidar(15000),
  cancelled: false,
  ...overrides,
});

async function arrange(snapshot: () => OrderSnapshot = () => base()) {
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
    }),
    persistence: createPostgresPersistence(db.pool),
    orders: { getOrderSnapshot: (id) => Promise.resolve(id === "ord-notice" ? snapshot() : undefined) },
    store: { bankAccountId: mock.bankAccountId, apiKeyId: mock.apiKeyId },
    clock: { now: () => new Date() },
    logger: silent,
    phoneKeySecret: SECRET,
  };
  return { pagaqr: await createPagaqr(deps), deps };
}

async function chargeAndPay(pagaqr: Awaited<ReturnType<typeof createPagaqr>>, channel: "qr" | "push" = "qr") {
  const started = await pagaqr.startCharge({
    orderId: "ord-notice" as OrderId,
    channel,
    ...(channel === "push" ? { phone: PHONE } : {}),
  });
  if (started.kind !== "qr" && started.kind !== "push_sent") throw new Error(`not charged: ${started.kind}`);
  const charge = await db.pool.query<{ charge_id: string }>("SELECT charge_id FROM pagaqr_attempts");
  const chargeId = charge.rows[0]?.charge_id ?? "";
  const { transactionId } = mock.pay(chargeId);
  return { chargeId, transactionId };
}

const deliver = async (pagaqr: Awaited<ReturnType<typeof createPagaqr>>, transactionId: string) => {
  const notice = await mock.prepareWebhook(transactionId);
  return pagaqr.handlePaymentNotice({
    rawBody: new TextEncoder().encode(notice.body),
    headers: notice.headers,
  });
};
const count = async (sql: string) => (await db.pool.query<{ n: number }>(sql)).rows[0]?.n;

/** The query body pey would return, so a test can change one field of it. */
async function rawTransaction(transactionId: string): Promise<Record<string, unknown>> {
  const response = await fetch(`${mock.baseUrl}/transaction/${transactionId}`, {
    headers: { authorization: `Bearer ${mock.apiKey}` },
  });
  return (await response.json()) as Record<string, unknown>;
}

function sign(id: string, body: string) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const key = Buffer.from(mock.webhookSecret.replace(/^whsec_/, ""), "base64");
  const signature = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
  return { "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": `v1,${signature}` };
}

test("confirms only with the authenticated query", async () => {
  const { pagaqr } = await arrange();
  const { transactionId } = await chargeAndPay(pagaqr);
  mock.script("GET", `/transaction/${transactionId}`, [{ kind: "respond", status: 404 }]);
  expect(await deliver(pagaqr, transactionId)).toMatchObject({ status: 200, decision: { kind: "pending" } });
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(0);
  expect(await deliver(pagaqr, transactionId)).toMatchObject({ status: 200, decision: { kind: "confirm" } });
});

test("confirms a paid order once, with one order to fulfil", async () => {
  const { pagaqr } = await arrange();
  const { transactionId } = await chargeAndPay(pagaqr);
  expect(await deliver(pagaqr, transactionId)).toMatchObject({ status: 200, decision: { kind: "confirm" } });
  expect(await deliver(pagaqr, transactionId)).toMatchObject({ status: 200 });
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(1);
  const orders = await pagaqr.takeOrdersToFulfill(10);
  expect(orders).toEqual([expect.objectContaining({ orderId: "ord-notice", transactionId, amount: 15000 })]);
  await pagaqr.acknowledgeFulfilled("ord-notice" as OrderId);
  expect(await pagaqr.getOrderStatus("ord-notice" as OrderId)).toEqual({ state: "paid" });
});

test("keeps a notice that disagrees with the query as an incident", async () => {
  const { pagaqr } = await arrange();
  const { transactionId } = await chargeAndPay(pagaqr);
  const body = await rawTransaction(transactionId);
  const text = JSON.stringify(body).replace(/"amount":150(\.0+)?/, '"amount":100.00');
  mock.script("GET", `/transaction/${transactionId}`, [{ kind: "raw-response", status: 200, body: text }]);
  expect(await deliver(pagaqr, transactionId)).toMatchObject({ status: 200, decision: { kind: "incident" } });
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(0);
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_incidents")).toBe(1);
});

test("answers 503 when the database fails, and the retry confirms", async () => {
  const { pagaqr } = await arrange();
  const { transactionId } = await chargeAndPay(pagaqr);
  await db.pool.query(`
    CREATE SEQUENCE fail_once;
    CREATE FUNCTION fail_once() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF nextval('fail_once') = 1 THEN RAISE EXCEPTION 'storage unavailable'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER fail_once BEFORE INSERT ON pagaqr_confirmations FOR EACH ROW EXECUTE FUNCTION fail_once();
  `);
  expect(await deliver(pagaqr, transactionId)).toEqual({ status: 503 });
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_events")).toBe(0);
  expect(await deliver(pagaqr, transactionId)).toMatchObject({ status: 200, decision: { kind: "confirm" } });
});

test("never confirms a cancelled order", async () => {
  let current = base();
  const { pagaqr } = await arrange(() => current);
  const { transactionId } = await chargeAndPay(pagaqr);
  current = base({ cancelled: true });
  expect(await deliver(pagaqr, transactionId)).toMatchObject({ status: 200, decision: { kind: "incident" } });
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(0);
});

test("confirms a paid push whatever its payable id", async () => {
  const { pagaqr } = await arrange();
  const { transactionId } = await chargeAndPay(pagaqr, "push");
  const body = await rawTransaction(transactionId);
  // pey's own example gives a push a payable id of its own, different from the transaction.
  const text = JSON.stringify({ ...body, payableId: "01HXYZ1234PUSHPAYABLE0000" });
  mock.script("GET", `/transaction/${transactionId}`, [{ kind: "raw-response", status: 200, body: text }]);
  expect(await deliver(pagaqr, transactionId)).toMatchObject({ status: 200, decision: { kind: "confirm" } });
});

test("records a payment for a charge this store does not know as an incident", async () => {
  const { pagaqr } = await arrange();
  const foreign = JSON.stringify({
    type: "codi.qr.payment_received",
    transactionId: "tx-foreign",
    codiQrId: "qr-foreign",
    apiKeyId: mock.apiKeyId,
    bankAccountId: mock.bankAccountId,
    amount: 150,
  });
  const answer = await pagaqr.handlePaymentNotice({
    rawBody: new TextEncoder().encode(foreign),
    headers: sign("msg_foreign", foreign),
  });
  expect(answer).toEqual({ status: 200 });
  const incidents = await db.pool.query<{
    reason: string;
    transaction_id: string;
    attempt_id: string | null;
  }>("SELECT reason, transaction_id, attempt_id FROM pagaqr_incidents");
  expect(incidents.rows).toEqual([
    { reason: "unknown_attempt", transaction_id: "tx-foreign", attempt_id: null },
  ]);
});

test("answers with what the database decided, not with what it asked for", async () => {
  const { pagaqr, deps } = await arrange();
  const { transactionId } = await chargeAndPay(pagaqr);
  const attempt = await deps.persistence.findAttempt({ orderId: "ord-notice" as OrderId });
  if (!attempt) throw new Error("no attempt");
  await deps.persistence.recordChargeFailed({ attemptId: attempt.attemptId });
  const answer = await deliver(pagaqr, transactionId);
  expect(answer).toMatchObject({ status: 200, decision: { kind: "incident", reason: "late_payment" } });
});

test("keeps a second payment of the same order as an incident", async () => {
  const { pagaqr } = await arrange();
  const { chargeId, transactionId } = await chargeAndPay(pagaqr);
  expect(await deliver(pagaqr, transactionId)).toMatchObject({ decision: { kind: "confirm" } });
  // The same QR paid again is a second, real transaction: kept, never confirmed twice.
  const second = mock.pay(chargeId).transactionId;
  expect(await deliver(pagaqr, second)).toMatchObject({
    status: 200,
    decision: { kind: "incident", reason: "duplicate_payment", transactionId: second },
  });
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(1);
});

async function reportDiscrepancy(pagaqr: Awaited<ReturnType<typeof createPagaqr>>, transactionId: string) {
  const notice = await mock.prepareWebhook(transactionId);
  const body = await rawTransaction(transactionId);
  mock.script("GET", `/transaction/${transactionId}`, [
    { kind: "respond", status: 200, body: { ...body, amount: 100 } },
  ]);
  return pagaqr.handlePaymentNotice({
    rawBody: new TextEncoder().encode(notice.body),
    headers: sign("msg-discrepant-observation", notice.body),
  });
}

test("records later discrepancies without offering a confirmed transaction for refund", async () => {
  const { pagaqr } = await arrange();
  const { chargeId, transactionId } = await chargeAndPay(pagaqr);
  expect(await deliver(pagaqr, transactionId)).toMatchObject({ decision: { kind: "confirm" } });
  expect(await reportDiscrepancy(pagaqr, transactionId)).toMatchObject({
    decision: { kind: "incident", reason: "notice_and_query_mismatch" },
  });

  const second = mock.pay(chargeId).transactionId;
  expect(await deliver(pagaqr, second)).toMatchObject({
    decision: { kind: "incident", reason: "duplicate_payment", transactionId: second },
  });
  expect(await pagaqr.getOrderTimeline(base().orderId)).toContainEqual(
    expect.objectContaining({ kind: "incident_recorded", reason: "notice_and_query_mismatch" }),
  );
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(1);
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_fulfillments")).toBe(1);
  expect(await pagaqr.listIncidents({ limit: 1 })).toEqual([
    expect.objectContaining({ transactionId: second, reason: "duplicate_payment" }),
  ]);
  expect(await pagaqr.listIncidents({ limit: 10 })).toHaveLength(1);
});

test("excludes a disputed transaction from refunds when its confirmation commits", async () => {
  const started = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const { deps } = await arrange();
  let firstQuery = true;
  const pagaqr = await createPagaqr({
    ...deps,
    gateway: {
      ...deps.gateway,
      async getTransaction(id) {
        const isFirst = firstQuery;
        firstQuery = false;
        const transaction = await deps.gateway.getTransaction(id);
        if (isFirst) {
          started.resolve();
          await resume.promise;
        }
        return transaction;
      },
    },
  });
  const { transactionId } = await chargeAndPay(pagaqr);
  const confirmation = deliver(pagaqr, transactionId);
  try {
    await Promise.race([
      started.promise,
      confirmation.then(() => {
        throw new Error("Confirmation did not reach the authenticated query barrier");
      }),
    ]);
    expect(await reportDiscrepancy(pagaqr, transactionId)).toMatchObject({
      decision: { kind: "incident", reason: "notice_and_query_mismatch" },
    });
  } finally {
    resume.resolve();
    await confirmation;
  }

  expect(await confirmation).toMatchObject({ decision: { kind: "confirm" } });
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(1);
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_fulfillments")).toBe(1);
  expect(await pagaqr.getOrderTimeline(base().orderId)).toContainEqual(
    expect.objectContaining({ kind: "incident_recorded", reason: "notice_and_query_mismatch" }),
  );
  expect(await pagaqr.listIncidents({ limit: 10 })).toEqual([]);
});

test("announces every recorded incident through the store logger", async () => {
  const { deps } = await arrange();
  const events: { event: string; fields: Readonly<Record<string, string>> }[] = [];
  const pagaqr = await createPagaqr({ ...deps, logger: createSafeLogger((entry) => events.push(entry)) });
  const { transactionId } = await chargeAndPay(pagaqr);
  const attempt = await deps.persistence.findAttempt({ orderId: "ord-notice" as OrderId });
  if (!attempt) throw new Error("no attempt");
  await deps.persistence.recordChargeFailed({ attemptId: attempt.attemptId });
  await deliver(pagaqr, transactionId);
  // The redelivery records nothing new, so it announces nothing new.
  await deliver(pagaqr, transactionId);
  expect(
    events
      .filter((entry) => entry.event === "payment_incident")
      .map(({ event, fields }) => ({ event, fields })),
  ).toEqual([{ event: "payment_incident", fields: { reason: "late_payment" } }]);
  expect(await pagaqr.listIncidents({ limit: 10 })).toEqual([
    expect.objectContaining({ reason: "late_payment", orderId: "ord-notice", transactionId }),
  ]);
});

test("records authenticated pending and duplicate notices without logging the body", async () => {
  const { deps } = await arrange();
  const events: string[] = [];
  const pagaqr = await createPagaqr({
    ...deps,
    logger: createSafeLogger((entry) => events.push(entry.event)),
  });
  const { transactionId } = await chargeAndPay(pagaqr);
  mock.script("GET", `/transaction/${transactionId}`, [{ kind: "respond", status: 404 }]);
  expect(await deliver(pagaqr, transactionId)).toMatchObject({ decision: { kind: "pending" } });
  expect(await deliver(pagaqr, transactionId)).toMatchObject({ decision: { kind: "confirm" } });
  expect(await deliver(pagaqr, transactionId)).toEqual({ status: 200 });
  expect(events).toEqual([
    "notice_authenticated",
    "notice_pending",
    "notice_authenticated",
    "notice_authenticated",
    "notice_duplicate",
  ]);
});

test("exports the original receipt before settlement and preserves it through redelivery", async () => {
  const { pagaqr } = await arrange();
  const { transactionId, chargeId } = await chargeAndPay(pagaqr);
  const orderId = "ord-notice" as OrderId;
  const prepared = await mock.prepareWebhook(transactionId);
  const encoded = new TextEncoder().encode(prepared.body + "\n");
  const bodyHash = createHash("sha256").update(encoded).digest("hex");
  const receivedAt = new Date("2026-12-01T15:13:14Z");
  const raw = { rawBody: encoded, headers: sign("msg-first-receipt", prepared.body + "\n"), receivedAt };
  const exporter = Reflect.get(postgres, "exportOrderEvidence") as
    | ((
        pool: typeof db.pool,
        orderId: OrderId,
        authorize: (id: OrderId) => boolean,
      ) => Promise<
        | {
            evidence: Record<string, unknown>;
            integrity: { sha256: string };
          }
        | undefined
      >)
    | undefined;
  mock.script("GET", `/transaction/${transactionId}`, [{ kind: "respond", status: 404 }]);
  expect(await pagaqr.handlePaymentNotice(raw)).toMatchObject({ decision: { kind: "pending" } });
  expect(exporter).toBeTypeOf("function");
  expect(await exporter?.(db.pool, orderId, () => false)).toBeUndefined();
  const pending = await exporter?.(db.pool, orderId, () => true);
  expect(pending?.evidence).toMatchObject({
    formatVersion: 1,
    orderId,
    confirmation: null,
    receipts: [
      {
        eventId: "msg-first-receipt",
        transactionId,
        chargeId,
        bodySha256: bodyHash,
        receivedAt,
        processing: "received",
      },
    ],
  });
  const replay = {
    rawBody: encoded,
    headers: sign("msg-first-receipt", prepared.body + "\n"),
  };
  expect(await pagaqr.handlePaymentNotice(replay)).toMatchObject({ decision: { kind: "confirm" } });
  expect(await pagaqr.handlePaymentNotice(replay)).toEqual({ status: 200 });
  await pagaqr.takeOrdersToFulfill(10);
  await pagaqr.acknowledgeFulfilled(orderId);
  const exported = await exporter?.(db.pool, orderId, () => true);
  expect(exported?.evidence).toMatchObject({
    confirmation: { transactionId, amount: 15000 },
    receipts: [{ bodySha256: bodyHash, receivedAt, processing: "recorded" }],
  });
  const fulfillment = exported?.evidence["fulfillment"] as { acknowledgedAt?: unknown } | undefined;
  expect(fulfillment?.acknowledgedAt).toBeInstanceOf(Date);
  expect(exported?.integrity.sha256).toBe(
    createHash("sha256").update(JSON.stringify(exported?.evidence)).digest("hex"),
  );
  expect(JSON.stringify(exported)).not.toContain(prepared.body);
  expect(JSON.stringify(exported)).not.toContain("webhook-signature");
  expect(JSON.stringify(exported)).not.toContain(mock.webhookSecret);
});

test("does not settle a revised body under the receipt of an earlier delivery", async () => {
  const { pagaqr } = await arrange();
  const { transactionId } = await chargeAndPay(pagaqr);
  const original = (await mock.prepareWebhook(transactionId)).body;
  const changed = original.replace('"type"', '"fixtureRevision":2,"type"');
  expect(changed).not.toBe(original);
  const id = "fixture-revised-notice";
  const send = (body: string) =>
    pagaqr.handlePaymentNotice({ rawBody: new TextEncoder().encode(body), headers: sign(id, body) });
  mock.script("GET", "/transaction/" + transactionId, [{ kind: "respond", status: 404 }]);
  expect(await send(original)).toMatchObject({ status: 200, decision: { kind: "pending" } });
  expect(await send(changed)).toEqual({ status: 503 });
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_events")).toBe(0);
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(0);
  expect((await db.pool.query("SELECT body_sha256 FROM pagaqr_notice_receipts")).rows).toEqual([
    { body_sha256: createHash("sha256").update(original).digest("hex") },
  ]);
  expect(await send(original)).toMatchObject({ status: 200, decision: { kind: "confirm" } });
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(1);
});

test("does not attribute a later receipt to an existing event without a content link", async () => {
  const { pagaqr } = await arrange();
  const { chargeId, transactionId } = await chargeAndPay(pagaqr);
  const orderId = "ord-notice" as OrderId;
  const legacy = createPostgresPersistence(db.pool);
  const attempt = await legacy.findAttempt({ chargeId });
  if (!attempt) throw new Error("Missing historical attempt fixture");
  const eventId = "fixture-already-settled";
  await legacy.applyNotice({
    eventId,
    receivedAt: new Date("2026-12-01T15:00:00Z"),
    attemptId: attempt.attemptId,
    decision: { kind: "confirm", amount: centavosSinValidar(15000), transactionId, alerts: [] },
  });
  const original = (await mock.prepareWebhook(transactionId)).body;
  const redelivery = original.replace('"type"', '"fixtureRevision":2,"type"');
  expect(redelivery).not.toBe(original);
  expect(
    await pagaqr.handlePaymentNotice({
      rawBody: new TextEncoder().encode(redelivery),
      headers: sign(eventId, redelivery),
    }),
  ).toEqual({ status: 200 });
  const normal = await postgres.exportOrderEvidence(db.pool, orderId, () => true);
  expect(normal?.evidence.receipts).toHaveLength(1);
  expect(normal?.evidence.receipts[0]?.receivedAt).toBeInstanceOf(Date);
  expect(normal?.evidence.receipts[0]).toMatchObject({
    eventId,
    transactionId,
    chargeId,
    bodySha256: createHash("sha256").update(redelivery).digest("hex"),
    processing: "received",
    eventRecordedAt: null,
  });
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_confirmations")).toBe(1);
});
