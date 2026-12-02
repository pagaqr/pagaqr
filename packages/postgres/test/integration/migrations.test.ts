import { afterEach, beforeEach, expect, test } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { migrate } from "../../src/index.js";

let db: IsolatedDatabase;
beforeEach(async () => {
  db = await isolatedDatabase();
});
afterEach(async () => {
  await db.dispose();
});

async function tables(): Promise<string[]> {
  const result = await db.pool.query<{ table_name: string }>(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
  );
  return result.rows.map((row) => row.table_name);
}

test("creates the attempts, events, confirmations and incidents tables", async () => {
  await migrate(db.pool);
  expect(await tables()).toEqual(
    expect.arrayContaining([
      "pagaqr_attempts",
      "pagaqr_confirmations",
      "pagaqr_events",
      "pagaqr_incidents",
      "pagaqr_migrations",
    ]),
  );
});

test("applies each migration once", async () => {
  await migrate(db.pool);
  const before = await tables();
  await migrate(db.pool);
  expect(await tables()).toEqual(before);
  const applied = await db.pool.query<{ n: number }>("SELECT count(*)::int AS n FROM pagaqr_migrations");
  expect(applied.rows[0]?.n).toBeGreaterThan(0);
});
