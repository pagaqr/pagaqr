import type { Pool } from "pg";
import { afterAll, describe, expect, test } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { chooseOrderRepository } from "../../src/store/instance";
import { cancelOrder } from "../../src/store/orders";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";
import { openOrder, orderRepositoryContract } from "../support/order-repository-contract";

const opened: IsolatedDatabase[] = [];
afterAll(async () => {
  await Promise.all(opened.map((db) => db.dispose()));
});

async function database() {
  const db = await isolatedDatabase();
  opened.push(db);
  return db;
}

orderRepositoryContract("Postgres", async () => createPostgresOrderRepository((await database()).pool));

/** Whether `count` sessions of this database wait on a lock. */
async function waiting(pool: Pool, count: number): Promise<boolean> {
  const deadline = Date.now() + 5_000;
  for (;;) {
    const { rows } = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if ((rows[0]?.n ?? 0) >= count) return true;
    if (Date.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe("orders on Postgres", () => {
  test("lets one of two simultaneous changes win and refuses the other", async () => {
    const db = await database();
    const repo = createPostgresOrderRepository(db.pool);
    const order = openOrder();
    await repo.insert(order);
    const barrier = await db.pool.connect();
    try {
      await barrier.query("BEGIN");
      await barrier.query("SELECT 1 FROM store_orders WHERE order_id = $1 FOR UPDATE", [order.id]);
      const cancelled = cancelOrder(order);
      if (!cancelled.ok) throw new Error("expected a cancellation");
      const first = repo.replace({ ...order, version: 2, totalCentavos: 30000 }, 1);
      const second = repo.replace(cancelled.value, 1);
      expect(await waiting(db.pool, 2)).toBe(true);
      await barrier.query("COMMIT");
      expect([await first, await second].sort()).toEqual([false, true]);
    } finally {
      await barrier.query("ROLLBACK").catch(() => undefined);
      barrier.release();
    }
  });

  test("creates its tables idempotently", async () => {
    const db = await database();
    await migrateStore(db.pool);
    await Promise.all([migrateStore(db.pool), migrateStore(db.pool)]);
    const { rows } = await db.pool.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = 'store_orders'",
    );
    expect(rows[0]?.n).toBe(1);
  });

  test("keeps orders in Postgres when the store has a database", async () => {
    const db = await database();
    const repo = chooseOrderRepository({ DATABASE_URL: db.url, NODE_ENV: "production" });
    const order = openOrder();
    await repo.insert(order);
    expect(await createPostgresOrderRepository(db.pool).get(order.id)).toEqual(order);
  });

  test("refuses to keep orders in memory in production", () => {
    expect(() => chooseOrderRepository({ NODE_ENV: "production" })).toThrow(/DATABASE_URL/);
    expect(chooseOrderRepository({ NODE_ENV: "development" })).toBeDefined();
  });
});

test("does not create an orders pool from an unverified deployed database URL", () => {
  expect(() =>
    chooseOrderRepository({
      PAGAQR_ENVIRONMENT: "test",
      VERCEL_ENV: "production",
      DATABASE_URL: "postgres://app:fixture@db.example.invalid/orders?sslmode=require",
    }),
  ).toThrow("DATABASE_URL");
});

test("keeps the first availability of each privacy notice version by order", async () => {
  const db = await database();
  const repo = createPostgresOrderRepository(db.pool);
  const order = openOrder();
  const first = new Date("2026-12-03T15:00:00Z");
  const later = new Date("2026-12-03T16:00:00Z");
  expect(await repo.insert(order)).toBe(true);
  const record = Reflect.get(repo, "recordPrivacyNotice") as
    ((id: typeof order.id, version: string, at: Date) => Promise<boolean>) | undefined;
  expect(record).toBeTypeOf("function");
  expect(await record?.(order.id, "example-v1", first)).toBe(true);
  expect(await record?.(order.id, "example-v1", later)).toBe(false);
  expect(await record?.(order.id, "example-v2", later)).toBe(true);
  expect(
    (
      await db.pool.query(
        "SELECT order_id, notice_version, available_at FROM store_privacy_notices ORDER BY notice_version",
      )
    ).rows,
  ).toEqual([
    { order_id: order.id, notice_version: "example-v1", available_at: first },
    { order_id: order.id, notice_version: "example-v2", available_at: later },
  ]);
});

test("passes order lookups to Postgres as bound values", async () => {
  const calls: unknown[][] = [];
  const pool = {
    query(...args: unknown[]) {
      calls.push(args);
      return Promise.resolve({ rows: [] });
    },
  } as unknown as Pool;
  const order = openOrder();
  await expect(createPostgresOrderRepository(pool, async () => {}).get(order.id)).resolves.toBeUndefined();
  expect(calls).toEqual([[expect.stringMatching(/WHERE order_id = \$1$/), [order.id]]]);
});
