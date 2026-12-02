import { afterAll, beforeAll, expect, test } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";

let first: IsolatedDatabase;
let second: IsolatedDatabase;

beforeAll(async () => {
  first = await isolatedDatabase();
  second = await isolatedDatabase();
});

afterAll(async () => {
  await second?.dispose();
  await first?.dispose();
});

test("connects to an isolated test database per worker", async () => {
  expect(first.name).toMatch(/^pagaqr_test_/);
  expect(second.name).not.toBe(first.name);
  await first.pool.query("CREATE TABLE marker (id int)");
  const seen = await second.pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = 'marker'",
  );
  expect(seen.rows[0]?.n).toBe(0);
  const version = await first.pool.query<{ server_version: string }>("SHOW server_version");
  expect(version.rows[0]?.server_version).toMatch(/^19\./);
});
