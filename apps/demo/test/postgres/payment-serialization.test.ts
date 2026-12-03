import { createPostgresPersistence, migrate } from "@pagaqr/postgres";
import { createSafeLogger } from "pagaqr";
import type { GatewayTransaction, PaymentGatewayPort, PersistencePort } from "pagaqr";
import { PEY_PROFILE } from "pagaqr/pey";
import { afterEach, expect, test, vi } from "vitest";
import { createPagaqrPort } from "../../../../packages/pagaqr/src/app/create-pagaqr.js";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { buyerSessionHash, newBuyerSession } from "../../src/store/buyer-session";
import { catalog } from "../../src/store/catalog";
import { createOrderRoutes } from "../../src/store/order-routes";
import { createOrderService } from "../../src/store/order-service";
import { createOrderSnapshotPort } from "../../src/store/order-snapshot";
import { createPostgresOrderRepository, readPostgresOrderSnapshot } from "../../src/store/postgres-orders";

const ORIGIN = "http://localhost:3000";
const AMOUNT = "85.00";
const CHARGE = "synthetic-charge";
const TX = "synthetic-transaction";
const STORE = { bankAccountId: "synthetic-account", apiKeyId: "synthetic-key" };
const item = (quantity: number) => ({ productId: "taza-barro", quantity });
const startedAt = Date.parse("2026-12-02T12:00:00Z");
let db: IsolatedDatabase | undefined;

afterEach(async () => {
  await db?.dispose();
  db = undefined;
});

function barrier() {
  const entered = Promise.withResolvers<void>();
  const resumed = Promise.withResolvers<void>();
  return {
    entered: entered.promise,
    release: () => resumed.resolve(),
    async wait() {
      entered.resolve();
      await resumed.promise;
    },
  };
}

async function fixture() {
  const database = (db = await isolatedDatabase());
  await migrate(database.pool);
  const repo = createPostgresOrderRepository(database.pool);
  const service = createOrderService(repo, catalog);
  const session = newBuyerSession();
  const created = await service.create([item(1)], buyerSessionHash(session));
  if (!created.ok) throw new Error("Expected a demo order");
  const orderId = created.value.id;
  const orders = createOrderSnapshotPort(repo);
  let beforeSnapshot: (() => Promise<void>) | undefined;
  const persistence = createPostgresPersistence(database.pool, {
    async readOrderSnapshot(client, id) {
      await beforeSnapshot?.();
      return readPostgresOrderSnapshot(client, id);
    },
  });

  let now = startedAt;
  const clock = { now: () => new Date(now) };
  let reference: string | undefined;
  const transaction = (): GatewayTransaction => ({
    transactionId: TX,
    chargeId: CHARGE,
    ...(reference === undefined ? {} : { reference }),
    status: "PAID",
    paymentMethod: "CODI",
    payableType: PEY_PROFILE.payableTypeByChannel.push,
    currency: "MXN",
    bankAccountId: STORE.bankAccountId,
    paidAt: new Date(startedAt),
    amount: AMOUNT,
    base: AMOUNT,
    tip: "0",
    fee: "0",
  });
  const emit = vi.fn((input: { reference: string }) => {
    reference = input.reference;
    return Promise.resolve({ kind: "created" as const, chargeId: CHARGE });
  });
  const query = vi.fn(() => Promise.resolve(transaction()));
  const listing = vi.fn(() =>
    Promise.resolve<{ items: GatewayTransaction[]; nextCursor: string | null }>({
      items: [transaction()],
      nextCursor: null,
    }),
  );
  const gateway: PaymentGatewayPort = {
    profile: PEY_PROFILE,
    baseUrl: ORIGIN,
    bankAccountId: STORE.bankAccountId,
    isCredential: () => true,
    parseNotice: () => ({ ...STORE, transactionId: TX, chargeId: CHARGE, amount: AMOUNT }),
    createQrCharge: emit,
    createPushCharge: emit,
    getTransaction: query,
    listAccountTransactions: listing,
    getBankAccount: () => Promise.resolve({ active: true, clabe: "000000000000000000" }),
  };
  const sdkFor = (port: PersistencePort = persistence) =>
    createPagaqrPort({
      config: {
        environment: "test",
        gatewayBaseUrl: ORIGIN,
        bankAccountId: STORE.bankAccountId,
        approvedClabe: "000000000000000000",
        webhookSecrets: ["synthetic-webhook-secret"],
        pushExpirationSeconds: 600,
        qrExpirationSeconds: 600,
      },
      verifyNotice: () => ({ ok: true, eventId: "synthetic-event", body: "{}" }),
      gateway,
      persistence: port,
      orders,
      store: STORE,
      clock,
      logger: createSafeLogger(() => undefined),
      phoneKeySecret: "synthetic-serialization-phone-key-01",
    });
  const sdk = sdkFor();
  const charge = (port = sdk) =>
    port.startCharge({ orderId, expectedVersion: 1, channel: "push", phone: "5511000000" });
  const notice = () => sdk.handlePaymentNotice({ rawBody: new Uint8Array(), headers: {} });
  const patch = (body: unknown) =>
    createOrderRoutes(service).PATCH(
      new Request(ORIGIN + "/api/store/orders/" + orderId, {
        method: "PATCH",
        headers: { Origin: ORIGIN, cookie: "pagaqr_buyer=" + session },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ orderId }) },
    );
  const outcome = async () => {
    const confirmed = await persistence.confirmedTransactionId(orderId);
    const { rows } = await database.pool.query<{ deliveries: number }>(
      "SELECT count(*)::int AS deliveries FROM pagaqr_fulfillments WHERE order_id = $1",
      [orderId],
    );
    return { confirmed, deliveries: rows[0]?.deliveries };
  };
  return {
    charge,
    emit,
    query,
    listing,
    transaction,
    persistence,
    sdkFor,
    sdk,
    notice,
    orderId,
    patch,
    outcome,
    read: () => repo.get(orderId),
    advance: (milliseconds: number) => (now = startedAt + milliseconds),
    beforeSnapshot: (callback: () => Promise<void>) => (beforeSnapshot = callback),
    async editIsWaiting() {
      for (let checked = 0; checked < 200; checked++) {
        const { rows } = await database.pool.query<{ waiting: boolean }>(
          `SELECT EXISTS (
             SELECT 1 FROM pg_locks
             WHERE locktype = 'advisory' AND NOT granted
               AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
           ) AS waiting`,
        );
        if (rows[0]?.waiting) return true;
      }
      return false;
    },
    async bindExistingChargeToAnotherOrder() {
      const another = await service.create([item(1)], buyerSessionHash(session));
      if (!another.ok) throw new Error("Expected another demo order");
      const snapshot = await orders.getOrderSnapshot(another.value.id);
      if (!snapshot) throw new Error("Expected another order snapshot");
      const reserved = await persistence.reserveCharge({
        snapshot,
        channel: "push",
        now: clock.now(),
        expiresAt: new Date(now + 600_000),
      });
      if (!reserved.reserved) throw new Error("Expected another reservation");
      await persistence.recordChargeIssued({ attemptId: reserved.attempt.attemptId, chargeId: CHARGE });
    },
  };
}

test("does not reserve or emit when the order change wins before reservation", async () => {
  const f = await fixture();
  const held = barrier();
  const charging = f.charge(
    f.sdkFor({
      ...f.persistence,
      async reserveCharge(input) {
        await held.wait();
        return f.persistence.reserveCharge(input);
      },
    }),
  );
  try {
    await held.entered;
    expect((await f.patch({ items: [item(2)] })).status).toBe(200);
  } finally {
    held.release();
    await Promise.allSettled([charging]);
  }
  expect(await charging).toEqual({ kind: "rejected", reason: "order_changed" });
  expect(f.emit).not.toHaveBeenCalled();
  expect(await f.persistence.findAttempt({ orderId: f.orderId })).toBeUndefined();
});

test("notice does not settle a replaced order from an earlier snapshot", async () => {
  const f = await fixture();
  expect(await f.charge()).toMatchObject({ kind: "push_sent" });
  const held = barrier();
  f.query.mockImplementationOnce(async () => {
    await held.wait();
    return f.transaction();
  });
  const settling = f.notice();
  try {
    await held.entered;
    expect((await f.patch({ items: [item(2)] })).status).toBe(200);
  } finally {
    held.release();
    await Promise.allSettled([settling]);
  }
  expect(await settling).toMatchObject({ status: 200, decision: { kind: "incident" } });
  expect(await f.outcome()).toEqual({ confirmed: null, deliveries: 0 });
  expect(await f.persistence.listIncidents({ limit: 10 })).toMatchObject([
    { reason: "stale_order_version", transactionId: TX },
  ]);
});

test("reconciliation does not settle a replaced order from an earlier snapshot", async () => {
  const f = await fixture();
  expect(await f.charge()).toMatchObject({ kind: "push_sent" });
  const held = barrier();
  const settling = f
    .sdkFor({
      ...f.persistence,
      async applyReconciliation(input) {
        await held.wait();
        return f.persistence.applyReconciliation(input);
      },
    })
    .reconcile({});
  try {
    await held.entered;
    expect((await f.patch({ cancel: true })).status).toBe(200);
  } finally {
    held.release();
    await Promise.allSettled([settling]);
  }
  expect(await settling).toMatchObject([{ kind: "incident", transactionId: TX }]);
  expect(await f.outcome()).toEqual({ confirmed: null, deliveries: 0 });
  expect(await f.persistence.listIncidents({ limit: 10 })).toHaveLength(1);
});

test("rejects changes to an already confirmed order", async () => {
  const f = await fixture();
  expect(await f.charge()).toMatchObject({ kind: "push_sent" });
  const held = barrier();
  f.beforeSnapshot(() => held.wait());
  const settling = f.notice();
  await held.entered;
  const editing = f.patch({ items: [item(2)] });
  try {
    expect(await f.editIsWaiting()).toBe(true);
  } finally {
    held.release();
    await Promise.allSettled([settling, editing]);
  }
  expect(await settling).toMatchObject({ decision: { kind: "confirm" } });
  expect(await f.outcome()).toEqual({ confirmed: TX, deliveries: 1 });
  expect((await editing).status).toBe(409);
  expect((await f.patch({ cancel: true })).status).toBe(409);
  expect(await f.read()).toMatchObject({ version: 1, totalCentavos: 8500, cancelled: false });
});

test("rejects a no-op change to an already confirmed order", async () => {
  const f = await fixture();
  expect(await f.charge()).toMatchObject({ kind: "push_sent" });
  expect(await f.notice()).toMatchObject({ decision: { kind: "confirm" } });
  expect((await f.patch({ items: [item(1)] })).status).toBe(409);
});

test("keeps the version when the stored lines are unchanged", async () => {
  const f = await fixture();
  const result = await f.patch({ items: [item(1)] });
  expect(result.status).toBe(200);
  expect(await f.read()).toMatchObject({ version: 1, totalCentavos: 8500 });
});

async function interruptCharge(f: Awaited<ReturnType<typeof fixture>>) {
  const interrupted = f.sdkFor({
    ...f.persistence,
    recordChargeIssued: () => Promise.reject(new Error("Synthetic interruption after the gateway accepted")),
  });
  await expect(f.charge(interrupted)).rejects.toThrow("Synthetic interruption");
  expect(f.emit).toHaveBeenCalledTimes(1);
  expect(await f.persistence.findAttempt({ orderId: f.orderId })).toMatchObject({
    state: "pending",
    chargeId: null,
  });
}

test("recovers a paid reservation after the charge process was interrupted", async () => {
  const f = await fixture();
  await interruptCharge(f);
  f.advance(59_999);
  expect(await f.sdk.reconcile({})).toEqual([]);
  expect(f.listing).not.toHaveBeenCalled();
  expect(await f.outcome()).toEqual({ confirmed: null, deliveries: 0 });

  f.advance(60_000);
  expect(await f.sdk.reconcile({})).toMatchObject([{ kind: "confirm", transactionId: TX }]);
  expect(await f.persistence.findAttempt({ orderId: f.orderId })).toMatchObject({
    state: "paid",
    chargeId: CHARGE,
  });
  expect(await f.outcome()).toEqual({ confirmed: TX, deliveries: 1 });
  expect(await f.sdk.reconcile({})).toEqual([]);
  expect(await f.outcome()).toEqual({ confirmed: TX, deliveries: 1 });
  expect(f.emit).toHaveBeenCalledTimes(1);
});

test("keeps an orphan reservation pending without a matching reference", async () => {
  const f = await fixture();
  await interruptCharge(f);
  f.advance(60_000);
  f.listing.mockResolvedValueOnce({
    items: [{ ...f.transaction(), reference: "different-reference" }],
    nextCursor: null,
  });
  expect(await f.sdk.reconcile({})).toMatchObject([{ kind: "pending" }]);
  expect(await f.outcome()).toEqual({ confirmed: null, deliveries: 0 });
  expect(await f.charge()).toMatchObject({ kind: "rejected", reason: "active_attempt" });
  expect(f.emit).toHaveBeenCalledTimes(1);
  expect(await f.persistence.findAttempt({ orderId: f.orderId })).toMatchObject({
    state: "pending",
    chargeId: null,
  });
});

test.each([
  [{ bankAccountId: "another-synthetic-account" }, "account_mismatch"],
  [{ amount: "84.00", base: "84.00" }, "amount_short"],
])("applies the normal payment checks to an orphan reservation (%j)", async (override, reason) => {
  const f = await fixture();
  await interruptCharge(f);
  f.advance(60_000);
  f.listing.mockResolvedValueOnce({ items: [{ ...f.transaction(), ...override }], nextCursor: null });
  expect(await f.sdk.reconcile({})).toMatchObject([{ kind: "incident", reason, transactionId: TX }]);
  expect(await f.outcome()).toEqual({ confirmed: null, deliveries: 0 });
  expect(await f.persistence.listIncidents({ limit: 10 })).toMatchObject([{ reason, transactionId: TX }]);
  expect(await f.persistence.findAttempt({ orderId: f.orderId })).toMatchObject({
    state: "pending",
    chargeId: null,
  });
});

test("keeps the actual charge recoverable when a different association wins", async () => {
  const f = await fixture();
  await interruptCharge(f);
  f.advance(60_000);
  const currentCharge = "actual-synthetic-charge";
  const competing = f.sdkFor({
    ...f.persistence,
    async applyReconciliation(input) {
      await f.persistence.recordChargeIssued({ attemptId: input.attemptId, chargeId: currentCharge });
      return f.persistence.applyReconciliation(input);
    },
  });
  expect(await competing.reconcile({})).toMatchObject([{ kind: "incident", reason: "unknown_attempt" }]);
  expect(await f.outcome()).toEqual({ confirmed: null, deliveries: 0 });
  expect(await f.persistence.listIncidents({ limit: 10 })).toMatchObject([
    { attemptId: null, transactionId: TX },
  ]);
  expect(await f.persistence.findAttempt({ orderId: f.orderId })).toMatchObject({
    state: "charge_issued",
    chargeId: currentCharge,
  });

  const actualTx = "actual-synthetic-payment";
  f.listing.mockResolvedValueOnce({
    items: [{ ...f.transaction(), chargeId: currentCharge, transactionId: actualTx }],
    nextCursor: null,
  });
  expect(await f.sdk.reconcile({})).toMatchObject([{ kind: "confirm", transactionId: actualTx }]);
  expect(await f.outcome()).toEqual({ confirmed: actualTx, deliveries: 1 });
});

test("records a colliding recovery as an incident without aborting reconciliation", async () => {
  const f = await fixture();
  await interruptCharge(f);
  await f.bindExistingChargeToAnotherOrder();
  f.advance(60_000);
  const result = await f.sdk.reconcile({ orderId: f.orderId }).catch(() => undefined);
  expect(result).toMatchObject([{ kind: "incident", reason: "unknown_attempt" }]);
  expect(await f.outcome()).toEqual({ confirmed: null, deliveries: 0 });
  expect(await f.persistence.listIncidents({ limit: 10 })).toMatchObject([
    { attemptId: null, transactionId: TX },
  ]);
  expect(await f.persistence.findAttempt({ orderId: f.orderId })).toMatchObject({
    state: "pending",
    chargeId: null,
  });
});
