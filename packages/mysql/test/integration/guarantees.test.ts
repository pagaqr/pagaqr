import mysql from "mysql2/promise";
import type { Centavos, OrderId, OrderSnapshot, SettlingDecision } from "pagaqr";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createMysqlPersistence, grantApplicationAccount, migrate } from "../../src/index.js";
import { createAccount, dropAccount, type IsolatedDatabase, isolatedDatabase } from "./support/database.js";

const now = new Date("2026-12-02T12:00:00.123Z");
const snapshot = (orderId: string, total = 15_000): OrderSnapshot => ({
  orderId: orderId as OrderId,
  version: 1,
  total: total as Centavos,
  cancelled: false,
});
const confirm = (transactionId: string, amount = 15_000): SettlingDecision => ({
  kind: "confirm",
  transactionId,
  amount: amount as Centavos,
  alerts: [],
});
const errnoOf = (error: unknown) => (error as { errno?: number }).errno;

let db: IsolatedDatabase;
beforeEach(async () => {
  db = await isolatedDatabase();
  await migrate(db.pool);
});
afterEach(async () => {
  await db.dispose();
});

async function issued(persistence: ReturnType<typeof createMysqlPersistence>, order: OrderSnapshot) {
  const reserved = await persistence.reserveCharge({
    snapshot: order,
    channel: "qr",
    expiresAt: new Date(now.getTime() + 600_000),
    now,
  });
  if (!reserved.reserved) throw new Error("not reserved");
  const chargeId = `chg-${order.orderId}`;
  await persistence.recordChargeIssued({ attemptId: reserved.attempt.attemptId, chargeId });
  return reserved.attempt.attemptId;
}

describe("schema", () => {
  test("keeps the confirmation in its own table with one row per order", async () => {
    const [keys] = await db.pool.query(
      `SELECT INDEX_NAME AS name, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS columns
       FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pagaqr_confirmations' AND NON_UNIQUE = 0
       GROUP BY INDEX_NAME`,
    );
    expect(keys).toContainEqual({ name: "pagaqr_confirmations_one_per_order", columns: "order_id" });
    const persistence = createMysqlPersistence(db.pool);
    const attemptId = await issued(persistence, snapshot("ord-unique"));
    await persistence.applyNotice({
      eventId: "evt-u",
      receivedAt: now,
      attemptId,
      decision: confirm("tx-u"),
    });
    // Whatever the application code does, the database refuses a second confirmation of the order.
    const second = db.pool.query(
      `INSERT INTO pagaqr_confirmations (order_id, attempt_id, transaction_id, amount, confirmed_at)
       VALUES ('ord-unique', ?, 'tx-other', 15000, '2026-12-02 12:00:00.000')`,
      [attemptId],
    );
    await expect(second.catch(errnoOf)).resolves.toBe(1062);
  });

  test("stores every table in InnoDB with binary identifiers", async () => {
    const [tables] = await db.pool.query(
      `SELECT TABLE_NAME AS name, ENGINE AS engine, TABLE_COLLATION AS collation
       FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME`,
    );
    expect(tables).toHaveLength(9);
    for (const table of tables as { engine: string; collation: string }[]) {
      // NO PAD: an identifier with a trailing space is another identifier.
      expect(table).toMatchObject({ engine: "InnoDB", collation: "utf8mb4_0900_bin" });
    }
  });

  test("prepares an empty database and prepares it again without losing data", async () => {
    const persistence = createMysqlPersistence(db.pool);
    const attemptId = await issued(persistence, snapshot("ord-kept"));
    await migrate(db.pool);
    await Promise.all([migrate(db.pool), migrate(db.pool)]);
    expect(await persistence.findAttempt({ attemptId })).toMatchObject({ state: "charge_issued" });
    const [applied] = await db.pool.query("SELECT name FROM pagaqr_migrations");
    expect(applied).toEqual([{ name: "001_initial" }]);
  });
});

describe("data", () => {
  test("round-trips cents and UTC instants exactly, whatever the session time zone", async () => {
    const owner = new URL(db.url);
    // One connection, moved to another zone and told to read dates in a third.
    const shifted = mysql.createPool({
      host: owner.hostname,
      port: Number(owner.port),
      user: decodeURIComponent(owner.username),
      password: decodeURIComponent(owner.password),
      database: db.name,
      connectionLimit: 1,
      timezone: "+05:00",
      allowPublicKeyRetrieval: true,
    });
    try {
      await shifted.query("SET time_zone = '+09:00'");
      const persistence = createMysqlPersistence(shifted);
      const max = Number.MAX_SAFE_INTEGER;
      const expiresAt = new Date("2027-03-14T01:59:59.999Z");
      const at = new Date("2026-12-31T23:59:59.001Z");
      const reserved = await persistence.reserveCharge({
        snapshot: snapshot("ord-exact", max),
        channel: "qr",
        expiresAt,
        now: at,
      });
      if (!reserved.reserved) throw new Error("not reserved");
      const read = await createMysqlPersistence(db.pool).findAttempt({
        attemptId: reserved.attempt.attemptId,
      });
      expect(read).toMatchObject({ amount: max, expiresAt, createdAt: at });
      expect(await persistence.findAttempt({ attemptId: reserved.attempt.attemptId })).toEqual(read);
      const [row] = (await db.pool.query(
        "SELECT CAST(expires_at AS CHAR) AS expires_at FROM pagaqr_attempts",
      )) as unknown as [{ expires_at: string }[]];
      expect(row[0]?.expires_at).toBe("2027-03-14 01:59:59.999");
      const [entry] = await persistence.getOrderTimeline("ord-exact" as OrderId);
      expect(entry).toMatchObject({ occurredAt: at, amount: max });
    } finally {
      await shifted.end();
    }
  });

  test("keeps identifiers that differ only in case apart", async () => {
    const persistence = createMysqlPersistence(db.pool);
    const upper = await issued(persistence, snapshot("ord-Case"));
    const lower = await issued(persistence, snapshot("ord-case"));
    expect(upper).not.toBe(lower);
    expect(
      await persistence.applyNotice({
        eventId: "EVT-1",
        receivedAt: now,
        attemptId: upper,
        decision: confirm("TX-1"),
      }),
    ).toBe("confirmed");
    expect(
      await persistence.applyNotice({
        eventId: "evt-1",
        receivedAt: now,
        attemptId: lower,
        decision: confirm("tx-1"),
      }),
    ).toBe("confirmed");
    expect(await persistence.confirmedTransactionId("ord-Case" as OrderId)).toBe("TX-1");
    expect(await persistence.confirmedTransactionId("ord-case" as OrderId)).toBe("tx-1");
    expect(await persistence.findAttempt({ chargeId: "chg-ord-case" })).toMatchObject({ attemptId: lower });
  });
});

describe("application account", () => {
  test("runs the payment and cannot administer the schema", async () => {
    const { user, password } = await createAccount(db.pool);
    const app = db.connect(user, password);
    try {
      await grantApplicationAccount(db.pool, user);
      const persistence = createMysqlPersistence(app);
      const attemptId = await issued(persistence, snapshot("ord-app"));
      expect(
        await persistence.applyNotice({
          eventId: "evt-app",
          receivedAt: now,
          attemptId,
          decision: confirm("tx-app"),
        }),
      ).toBe("confirmed");
      const refused = async (sql: string) =>
        errnoOf(
          await app.query(sql).then(
            () => undefined,
            (e: unknown) => e,
          ),
        );
      // 1142: the command is denied on the table; 1143: on the column; 1044: on the database.
      const denied = [1044, 1142, 1143];
      for (const sql of [
        "CREATE TABLE pagaqr_extra (id INT PRIMARY KEY)",
        "ALTER TABLE pagaqr_attempts ADD COLUMN extra INT",
        "DROP TABLE pagaqr_confirmations",
        "TRUNCATE TABLE pagaqr_events",
        "CREATE INDEX extra ON pagaqr_attempts (state)",
        "DELETE FROM pagaqr_confirmations",
        "UPDATE pagaqr_confirmations SET amount = 1",
        "UPDATE pagaqr_attempts SET amount = 1",
        "UPDATE pagaqr_order_timeline SET kind = 'charge_failed'",
        "INSERT INTO pagaqr_migrations (name) VALUES ('999_extra')",
      ]) {
        expect(denied, sql).toContain(await refused(sql));
      }
      await expect(grantApplicationAccount(db.pool, "root")).rejects.toThrow(/plain lowercase name/);
    } finally {
      await app.end();
      await dropAccount(db.pool, user);
    }
  });
});
