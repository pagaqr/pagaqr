import { centavosSinValidar, type OrderId, type OrderSnapshot } from "pagaqr";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  createMysqlPersistence,
  editUnpaidOrder,
  migrate,
  type ReadMysqlOrderSnapshot,
} from "../../src/index.js";
import { isolatedDatabase, type IsolatedDatabase } from "./support/database.js";

let db: IsolatedDatabase;
beforeEach(async () => {
  db = await isolatedDatabase();
  await migrate(db.pool);
  await db.pool.query("CREATE TABLE fixture_cart (version INT NOT NULL, total BIGINT NOT NULL)");
  await db.pool.query("INSERT INTO fixture_cart VALUES (1, 15000)");
});
afterEach(async () => {
  await db.dispose();
});

const orderId = "ord-live" as OrderId;
const snapshot: OrderSnapshot = { orderId, version: 1, total: centavosSinValidar(15000), cancelled: false };

/** The store's order as the fixture keeps it, read on the connection that holds the SDK's lock. */
const readCart: ReadMysqlOrderSnapshot = async (conn, id) => {
  const [rows] = await conn.query("SELECT version, CAST(total AS CHAR) AS total FROM fixture_cart");
  const row = (rows as { version: number; total: string }[])[0];
  return (
    row && {
      orderId: id,
      version: row.version,
      total: centavosSinValidar(Number(row.total)),
      cancelled: false,
    }
  );
};

/** An edit to version 2 that holds the order lock until `release` is called. */
function heldEdit() {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let locked!: () => void;
  const holding = new Promise<void>((resolve) => (locked = resolve));
  const edited = editUnpaidOrder(
    db.pool,
    orderId,
    async (conn) => {
      await conn.query("UPDATE fixture_cart SET version = 2, total = 20000");
      locked();
      await gate;
      return true;
    },
    { version: 2, cancelled: false },
  );
  return { edited, holding, release };
}

const at = new Date("2026-12-05T12:00:00Z");
const reserve = (persistence: ReturnType<typeof createMysqlPersistence>) =>
  persistence.reserveCharge({
    snapshot,
    channel: "qr",
    now: at,
    expiresAt: new Date(at.getTime() + 600_000),
  });

test("a reservation that races an edit waits for it and refuses the stale version", async () => {
  const persistence = createMysqlPersistence(db.pool, { readOrderSnapshot: readCart });
  const edit = heldEdit();
  await edit.holding;
  const reserved = reserve(persistence);
  const settled = vi.fn();
  void reserved.then(settled);
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(settled, "the reservation waits on the edit's order lock").not.toHaveBeenCalled();
  edit.release();
  expect(await edit.edited).toBe(true);
  expect(await reserved).toEqual({ reserved: false, reason: "order_changed" });
  expect(await persistence.findAttempt({ orderId })).toBeUndefined();
});

test("a confirmation that races an edit waits for it and keeps the money as an incident", async () => {
  const persistence = createMysqlPersistence(db.pool, { readOrderSnapshot: readCart });
  const reserved = await reserve(persistence);
  if (!reserved.reserved) throw new Error("not reserved");
  const { attemptId } = reserved.attempt;
  await persistence.recordChargeIssued({ attemptId, chargeId: "chg-1" });
  const edit = heldEdit();
  await edit.holding;
  const applied = persistence.applyReconciliation({
    attemptId,
    decidedAt: at,
    decision: { kind: "confirm", transactionId: "tx-1", amount: centavosSinValidar(15000), alerts: [] },
  });
  const settled = vi.fn();
  void applied.then(settled);
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(settled, "the confirmation waits on the edit's order lock").not.toHaveBeenCalled();
  edit.release();
  expect(await edit.edited).toBe(true);
  expect(await applied).toBe("stale_order_version");
  expect(await persistence.confirmedTransactionId(orderId)).toBeNull();
  expect((await persistence.listIncidents({ limit: 10 })).map((i) => i.reason)).toEqual([
    "stale_order_version",
  ]);
});

test("never calls the edit for a paid order", async () => {
  const persistence = createMysqlPersistence(db.pool, { readOrderSnapshot: readCart });
  const reserved = await reserve(persistence);
  if (!reserved.reserved) throw new Error("not reserved");
  await persistence.recordChargeIssued({ attemptId: reserved.attempt.attemptId, chargeId: "chg-1" });
  expect(
    await persistence.applyReconciliation({
      attemptId: reserved.attempt.attemptId,
      decidedAt: at,
      decision: { kind: "confirm", transactionId: "tx-1", amount: centavosSinValidar(15000), alerts: [] },
    }),
  ).toBe("confirmed");
  const forbidden = vi.fn(() => Promise.resolve(true));
  expect(await editUnpaidOrder(db.pool, orderId, forbidden)).toBe(false);
  expect(forbidden).not.toHaveBeenCalled();
});

test.each(["missing", "different"] as const)(
  "refuses a reservation when the reader returns a %s order",
  async (result) => {
    const persistence = createMysqlPersistence(db.pool, {
      readOrderSnapshot: () =>
        Promise.resolve(result === "missing" ? undefined : { ...snapshot, orderId: "ord-other" as OrderId }),
    });
    expect(await reserve(persistence)).toEqual({ reserved: false, reason: "order_changed" });
    expect(await persistence.findAttempt({ orderId })).toBeUndefined();
  },
);
