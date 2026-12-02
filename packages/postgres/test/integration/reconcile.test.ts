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
