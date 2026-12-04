import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import { centavosSinValidar, createSafeLogger, type OrderId, type OrderSnapshot } from "pagaqr";
import { createPagaqr, type CreatePagaqrDeps } from "pagaqr/app";
import { createNoticeVerifier } from "pagaqr/fetch";
import { createPeyGateway } from "pagaqr/pey";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresPersistence, migrate } from "../../src/index.js";
import { fixtureStartup, MOCK_APPROVED_CLABE } from "./support/startup.js";

// The reconciler finds a payment whose notice was lost, with the authenticated listing of the
// store's account. Without a verifiable match, the order stays pending.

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
const order = (id: string): OrderSnapshot => ({
  orderId: id as OrderId,
  version: 1,
  total: centavosSinValidar(15000),
  cancelled: false,
});

async function arrange(clock = { now: () => new Date() }, timeoutMs?: number) {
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
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
    }),
    persistence: createPostgresPersistence(db.pool),
    orders: { getOrderSnapshot: (id) => Promise.resolve(id.startsWith("ord-") ? order(id) : undefined) },
    store: { bankAccountId: mock.bankAccountId, apiKeyId: mock.apiKeyId },
    clock,
    logger: silent,
    phoneKeySecret: SECRET,
  };
  return { pagaqr: await createPagaqr(deps), deps };
}

async function charged(pagaqr: Awaited<ReturnType<typeof createPagaqr>>, id: string) {
  const started = await pagaqr.startCharge({ orderId: id as OrderId, channel: "qr" });
  if (started.kind !== "qr") throw new Error(`not charged: ${started.kind}`);
  const row = await db.pool.query<{ charge_id: string }>(
    "SELECT charge_id FROM pagaqr_attempts WHERE order_id = $1 AND NOT cancelled",
    [id],
  );
  return row.rows[0]?.charge_id ?? "";
}
const count = async (sql: string) => (await db.pool.query<{ n: number }>(sql)).rows[0]?.n;
const confirmed = async (id: string) =>
  (await db.pool.query("SELECT 1 FROM pagaqr_confirmations WHERE order_id = $1", [id])).rowCount ?? 0;

test("matches the lost payment by its charge", async () => {
  const { pagaqr } = await arrange();
  await charged(pagaqr, "ord-a");
  const other = await charged(pagaqr, "ord-b");
  mock.pay(other);
  const decisions = await pagaqr.reconcile({});
  expect(decisions.map((d) => d.kind).sort()).toEqual(["confirm", "pending"]);
  expect(await confirmed("ord-b")).toBe(1);
  expect(await confirmed("ord-a")).toBe(0);
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_incidents")).toBe(0);
});

test("identifies an uncertain attempt without a charge by its reference", async () => {
  const { pagaqr } = await arrange(undefined, 200);
  mock.script("POST", "/codi/qr", [{ kind: "hold-after-create" }]);
  expect(await pagaqr.startCharge({ orderId: "ord-u" as OrderId, channel: "qr" })).toMatchObject({
    kind: "uncertain",
  });
  const created = mock.creations().at(-1)?.id ?? "";
  mock.pay(created);
  expect(await pagaqr.reconcile({ orderId: "ord-u" as OrderId })).toEqual([
    expect.objectContaining({ kind: "confirm" }),
  ]);
  const attempt = await db.pool.query<{ charge_id: string }>("SELECT charge_id FROM pagaqr_attempts");
  expect(attempt.rows[0]?.charge_id).toBe(created);
  expect(await confirmed("ord-u")).toBe(1);
});

test("keeps an order pending when the listing has no match", async () => {
  const { pagaqr } = await arrange();
  await charged(pagaqr, "ord-p");
  expect(await pagaqr.reconcile({})).toEqual([expect.objectContaining({ kind: "pending" })]);
  expect(await confirmed("ord-p")).toBe(0);
});

test("keeps a matched transaction pending without applying a decision", async () => {
  const { pagaqr, deps } = await arrange();
  const chargeId = await charged(pagaqr, "ord-pending");
  mock.pay(chargeId);
  const list = deps.gateway.listAccountTransactions.bind(deps.gateway);
  vi.spyOn(deps.gateway, "listAccountTransactions").mockImplementationOnce(async (input) => {
    const page = await list(input);
    if (!page) throw new Error("Expected a gateway page");
    return { ...page, items: page.items.map((item) => ({ ...item, status: "PENDING" })) };
  });
  const apply = vi.spyOn(deps.persistence, "applyReconciliation");
  expect(await pagaqr.reconcile({ orderId: "ord-pending" as OrderId })).toEqual([
    { kind: "pending", reason: "transaction_not_paid" },
  ]);
  expect(apply).not.toHaveBeenCalled();
});

test("leaves what was already decided untouched", async () => {
  const { pagaqr, deps } = await arrange();
  const chargeId = await charged(pagaqr, "ord-i");
  const attempt = await deps.persistence.findAttempt({ chargeId });
  if (!attempt) throw new Error("no attempt");
  await deps.persistence.applyReconciliation({
    attemptId: attempt.attemptId,
    decidedAt: new Date(),
    decision: { kind: "incident", reason: "amount_short", transactionId: "tx-short" },
  });
  mock.pay(chargeId);
  expect(await pagaqr.reconcile({})).toEqual([]);
  expect(await pagaqr.reconcile({})).toEqual([]);
  expect(await count("SELECT count(*)::int AS n FROM pagaqr_incidents")).toBe(1);
  expect(await confirmed("ord-i")).toBe(0);
});

test("walks every page and stops at a cursor that does not advance", async () => {
  const { pagaqr, deps } = await arrange();
  // The lost payment is the oldest of 81, so the listing shows it on its second page.
  const target = await charged(pagaqr, "ord-w");
  mock.pay(target);
  for (let i = 0; i < 80; i++) {
    const charge = await deps.gateway.createQrCharge({
      amount: centavosSinValidar(100),
      reference: `other-${String(i)}`,
      expiresInSeconds: 600,
    });
    if (charge.kind === "created") mock.pay(charge.chargeId);
  }
  expect(await pagaqr.reconcile({})).toEqual([expect.objectContaining({ kind: "confirm" })]);

  const { pagaqr: second } = await arrange();
  await charged(second, "ord-x");
  const listing = `/transaction/bank-account/${mock.bankAccountId}`;
  const stuck = JSON.stringify({ items: [], nextToken: "c1" });
  mock.script("GET", listing, [
    { kind: "raw-response", status: 200, body: stuck },
    { kind: "raw-response", status: 200, body: stuck },
    { kind: "raw-response", status: 200, body: stuck },
  ]);
  const before = mock.requests().filter((r) => r.path === listing).length;
  expect(await second.reconcile({ orderId: "ord-x" as OrderId })).toEqual([
    expect.objectContaining({ kind: "pending" }),
  ]);
  expect(mock.requests().filter((r) => r.path === listing).length - before).toBe(2);
});

test("keeps a payment made in time after its attempt expired", async () => {
  let now = Date.now();
  const clock = { now: () => new Date(now) };
  const { pagaqr } = await arrange(clock);
  const chargeId = await charged(pagaqr, "ord-e");
  const { transactionId } = mock.pay(chargeId);
  // The notice is lost; the buyer comes back after the expiry and a new checkout expires the old attempt.
  now += 11 * 60_000;
  expect(await pagaqr.startCharge({ orderId: "ord-e" as OrderId, channel: "qr" })).toMatchObject({
    kind: "qr",
  });
  expect(await pagaqr.reconcile({ orderId: "ord-e" as OrderId })).toEqual([
    { kind: "incident", reason: "late_payment", transactionId },
    { kind: "pending", reason: "awaiting_verifiable_evidence" },
  ]);
  const incidents = await db.pool.query<{ reason: string }>("SELECT reason FROM pagaqr_incidents");
  expect(incidents.rows).toEqual([{ reason: "late_payment" }]);
});

test("reports a competing confirmation as a duplicate payment", async () => {
  const { pagaqr, deps } = await arrange();
  const chargeId = await charged(pagaqr, "ord-race");
  const { transactionId } = mock.pay(chargeId);
  const apply = deps.persistence.applyReconciliation.bind(deps.persistence);
  vi.spyOn(deps.persistence, "applyReconciliation").mockImplementationOnce(async (input) => {
    expect(
      await deps.persistence.applyNotice({
        eventId: "notice-won",
        receivedAt: input.decidedAt,
        attemptId: input.attemptId,
        decision: {
          kind: "confirm",
          transactionId: "tx-winner",
          amount: centavosSinValidar(15000),
          alerts: [],
        },
      }),
    ).toBe("confirmed");
    return apply(input);
  });
  expect(await pagaqr.reconcile({ orderId: "ord-race" as OrderId })).toEqual([
    { kind: "incident", reason: "duplicate_payment", transactionId },
  ]);
  expect(await deps.persistence.confirmedTransactionId("ord-race" as OrderId)).toBe("tx-winner");
});

test("finds the current attempt of an order when two share a millisecond", async () => {
  const { deps } = await arrange();
  const at = new Date();
  const reserve = (version: number) =>
    deps.persistence.reserveCharge({
      snapshot: { ...order("ord-t"), version },
      channel: "qr",
      expiresAt: new Date(at.getTime() + 600_000),
      now: at,
    });
  await reserve(1);
  const newer = await reserve(2);
  if (!newer.reserved) throw new Error("not reserved");
  expect(await deps.persistence.findAttempt({ orderId: "ord-t" as OrderId })).toMatchObject({
    attemptId: newer.attempt.attemptId,
    cancelled: false,
  });
});

const LIFETIME_MS = 10 * 60_000;
const GRACE_MS = 30 * 60_000;
const listingPath = () => `/transaction/bank-account/${mock.bankAccountId}`;
const attemptState = async (id: string) =>
  (await db.pool.query<{ state: string }>("SELECT state FROM pagaqr_attempts WHERE order_id = $1", [id]))
    .rows[0]?.state;

test("retires an abandoned attempt once the whole listing shows it unpaid", async () => {
  let now = Date.now();
  const { pagaqr } = await arrange({ now: () => new Date(now) });
  await charged(pagaqr, "ord-ab");
  // Nobody pays it; long after its expiry and grace, the whole listing has nothing of it.
  now += LIFETIME_MS + GRACE_MS + 1;
  await pagaqr.reconcile({});
  expect(await attemptState("ord-ab")).toBe("expired");
  const before = mock.requests().filter((r) => r.path === listingPath()).length;
  expect(await pagaqr.reconcile({})).toEqual([]);
  expect(mock.requests().filter((r) => r.path === listingPath()).length).toBe(before);
});

test("keeps an abandoned attempt while the listing does not cover its life", async () => {
  let now = Date.now();
  const { pagaqr } = await arrange({ now: () => new Date(now) });
  await charged(pagaqr, "ord-cv");
  now += LIFETIME_MS + GRACE_MS + 1;
  // The listing stops at a cursor that does not advance, before reaching the attempt's lifetime.
  const stuck = JSON.stringify({ items: [], nextToken: "c1" });
  mock.script("GET", listingPath(), [
    { kind: "raw-response", status: 200, body: stuck },
    { kind: "raw-response", status: 200, body: stuck },
  ]);
  expect(await pagaqr.reconcile({})).toEqual([expect.objectContaining({ kind: "pending" })]);
  expect(await attemptState("ord-cv")).toBe("charge_issued");
});

test("keeps reconciling an attempt within its grace", async () => {
  let now = Date.now();
  const { pagaqr } = await arrange({ now: () => new Date(now) });
  await charged(pagaqr, "ord-gr");
  now += LIFETIME_MS + GRACE_MS - 60_000;
  expect(await pagaqr.reconcile({})).toEqual([expect.objectContaining({ kind: "pending" })]);
  expect(await attemptState("ord-gr")).toBe("charge_issued");
});

test("retires an abandoned attempt when the listing reaches payments older than it", async () => {
  // Older by more than the margin that absorbs the drift between pey's clock and the store's.
  let now = Date.now() + 6 * 60_000;
  const { pagaqr, deps } = await arrange({ now: () => new Date(now) });
  // A payment made before the attempt existed: a listing that reaches it has covered the attempt.
  const older = await deps.gateway.createQrCharge({
    amount: centavosSinValidar(100),
    reference: "older",
    expiresInSeconds: 600,
  });
  if (older.kind !== "created") throw new Error("not created");
  mock.pay(older.chargeId);
  await charged(pagaqr, "ord-ol");
  const real = await fetch(`${mock.baseUrl}${listingPath()}`, {
    headers: { authorization: `Bearer ${mock.apiKey}` },
  });
  const page = (await real.json()) as Record<string, unknown>;
  const cut = JSON.stringify({ ...page, nextToken: "c9" });
  const stuck = JSON.stringify({ items: [], nextToken: "c9" });
  mock.script("GET", listingPath(), [
    { kind: "raw-response", status: 200, body: cut },
    { kind: "raw-response", status: 200, body: stuck },
  ]);
  now += LIFETIME_MS + GRACE_MS + 1;
  await pagaqr.reconcile({});
  expect(await attemptState("ord-ol")).toBe("expired");
});

test("announces an incident the reconciler records", async () => {
  let now = Date.now();
  const clock = { now: () => new Date(now) };
  const { deps } = await arrange(clock);
  const events: { event: string; fields: Readonly<Record<string, string>> }[] = [];
  const pagaqr = await createPagaqr({ ...deps, logger: createSafeLogger((entry) => events.push(entry)) });
  const chargeId = await charged(pagaqr, "ord-ai");
  mock.pay(chargeId);
  now += 11 * 60_000;
  await pagaqr.startCharge({ orderId: "ord-ai" as OrderId, channel: "qr" });
  await pagaqr.reconcile({ orderId: "ord-ai" as OrderId });
  expect(
    events
      .filter((entry) => entry.event === "payment_incident")
      .map(({ event, fields }) => ({ event, fields })),
  ).toEqual([{ event: "payment_incident", fields: { reason: "late_payment" } }]);
});

test("keeps an abandoned attempt when the older payment is within the clock margin", async () => {
  // A payment a minute before the attempt, by clocks that may drift: not proof the listing covered it.
  let now = Date.now() + 60_000;
  const { pagaqr, deps } = await arrange({ now: () => new Date(now) });
  const older = await deps.gateway.createQrCharge({
    amount: centavosSinValidar(100),
    reference: "near",
    expiresInSeconds: 600,
  });
  if (older.kind !== "created") throw new Error("not created");
  mock.pay(older.chargeId);
  await charged(pagaqr, "ord-mg");
  const real = await fetch(`${mock.baseUrl}${listingPath()}`, {
    headers: { authorization: `Bearer ${mock.apiKey}` },
  });
  const page = (await real.json()) as Record<string, unknown>;
  mock.script("GET", listingPath(), [
    { kind: "raw-response", status: 200, body: JSON.stringify({ ...page, nextToken: "c8" }) },
    { kind: "raw-response", status: 200, body: JSON.stringify({ items: [], nextToken: "c8" }) },
  ]);
  now += LIFETIME_MS + GRACE_MS + 1;
  await pagaqr.reconcile({});
  expect(await attemptState("ord-mg")).toBe("charge_issued");
});

test("records one incident for a transaction the reconciler and a late notice both see", async () => {
  let now = Date.now();
  const clock = { now: () => new Date(now) };
  const { deps } = await arrange(clock);
  const events: { event: string; fields: Readonly<Record<string, string>> }[] = [];
  const pagaqr = await createPagaqr({ ...deps, logger: createSafeLogger((entry) => events.push(entry)) });
  const chargeId = await charged(pagaqr, "ord-tw");
  const { transactionId } = mock.pay(chargeId);
  now += 11 * 60_000;
  await pagaqr.startCharge({ orderId: "ord-tw" as OrderId, channel: "qr" });
  await pagaqr.reconcile({ orderId: "ord-tw" as OrderId });
  // The notice that was lost arrives after all: the same money, not a second refund.
  const notice = await mock.prepareWebhook(transactionId);
  expect(
    await pagaqr.handlePaymentNotice({
      rawBody: new TextEncoder().encode(notice.body),
      headers: notice.headers,
    }),
  ).toEqual({ status: 200 });
  expect(await pagaqr.listIncidents({ limit: 10 })).toEqual([
    expect.objectContaining({ reason: "late_payment", transactionId }),
  ]);
  expect(events.filter((entry) => entry.event === "payment_incident")).toHaveLength(1);
});

test("stops reconciling an attempt whose money is already an incident", async () => {
  // The attempt expired before its payment; the notice could not match it and kept the money as
  // an unknown charge. The reconciler later finds the same money: no second incident, and the
  // attempt is done.
  let now = Date.now() - 20 * 60_000;
  const { pagaqr, deps } = await arrange({ now: () => new Date(now) });
  const chargeId = await charged(pagaqr, "ord-dn");
  const { transactionId } = mock.pay(chargeId);
  await deps.persistence.recordNotice({
    eventId: "evt-dn",
    receivedAt: new Date(now),
    incident: { reason: "unknown_attempt", transactionId },
  });
  now = Date.now();
  await pagaqr.reconcile({});
  expect(await attemptState("ord-dn")).toBe("expired");
  now += GRACE_MS + 1;
  const before = mock.requests().filter((r) => r.path === listingPath()).length;
  expect(await pagaqr.reconcile({})).toEqual([]);
  expect(mock.requests().filter((r) => r.path === listingPath()).length).toBe(before);
  expect(await pagaqr.listIncidents({ limit: 10 })).toHaveLength(1);
});

test("checks already confirmed payments even without open attempts", async () => {
  const { deps, pagaqr } = await arrange();
  const id = "ord-audit-payment" as OrderId;
  const chargeId = await charged(pagaqr, id);
  const { transactionId } = mock.pay(chargeId);
  expect((await pagaqr.reconcile({})).map((next) => next.kind)).toEqual(["confirm"]);
  const firstTimeline = await pagaqr.getOrderTimeline(id);
  let listings = 0;
  const events: string[] = [];
  const auditor = await createPagaqr({
    ...deps,
    gateway: {
      ...deps.gateway,
      listAccountTransactions: () => {
        listings++;
        return Promise.resolve({ items: [], nextCursor: null });
      },
    },
    logger: createSafeLogger((entry) => events.push(entry.event)),
  });
  expect(await auditor.reconcile({})).toEqual([]);
  expect(listings).toBe(1);
  expect(events).toEqual(["reconcile_confirmation_discrepancy"]);
  expect(await auditor.getOrderTimeline(id)).toEqual(firstTimeline);
  expect(await auditor.takeOrdersToFulfill(10)).toEqual([
    expect.objectContaining({ transactionId, orderId: id }),
  ]);
});

test("preserves an unknown result after a failed account listing", async () => {
  const { deps, pagaqr } = await arrange();
  mock.pay(await charged(pagaqr, "ord-audit-unknown"));
  await pagaqr.reconcile({});
  const events: string[] = [];
  const auditor = await createPagaqr({
    ...deps,
    gateway: { ...deps.gateway, listAccountTransactions: () => Promise.resolve(undefined) },
    logger: createSafeLogger((entry) => events.push(entry.event)),
  });
  expect(await auditor.reconcile({})).toEqual([]);
  expect(events).toEqual(["reconcile_listing_unavailable"]);
});

test("checks the full recorded payment evidence before accepting the same total", async () => {
  const { deps, pagaqr } = await arrange();
  const id = "ord-reconcile-breakdown" as OrderId;
  mock.pay(await charged(pagaqr, id));
  expect((await pagaqr.reconcile({})).map((value) => value.kind)).toEqual(["confirm"]);
  const before = await pagaqr.getOrderTimeline(id);
  const events: string[] = [];
  const page = await deps.gateway.listAccountTransactions({ bankAccountId: mock.bankAccountId });
  const auditor = await createPagaqr({
    ...deps,
    logger: createSafeLogger(({ event }) => events.push(event)),
  });
  expect(await auditor.reconcile({})).toEqual([]);
  expect(events).toEqual([]);
  if (!page || page.items.length === 0) throw new Error("Missing authenticated fixture");
  const altered = await createPagaqr({
    ...deps,
    gateway: {
      ...deps.gateway,
      listAccountTransactions: () =>
        Promise.resolve({
          ...page,
          items: page.items.map((transaction) => ({ ...transaction, base: "149.00", tip: "1.00" })),
        }),
    },
    logger: createSafeLogger(({ event }) => events.push(event)),
  });
  expect(await altered.reconcile({})).toEqual([]);
  expect(events).toEqual(["reconcile_confirmation_discrepancy"]);
  expect(await altered.getOrderTimeline(id)).toEqual(before);
});
