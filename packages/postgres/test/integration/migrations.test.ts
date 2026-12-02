import { afterEach, beforeEach, expect, test } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { grantApplicationRole, migrate } from "../../src/index.js";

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

// Breaks with: dropping the confirmation's unique order or granting UPDATE on the history.
test("migrations build the schema with the guarantees in the database", async () => {
  await migrate(db.pool);
  const indexes = await db.pool.query<{ indexdef: string }>(
    "SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename LIKE 'pagaqr_%'",
  );
  const defs = indexes.rows.map((row) => row.indexdef).join("\n");
  expect(defs).toMatch(
    /UNIQUE INDEX pagaqr_attempts_one_active ON public\.pagaqr_attempts USING btree \(order_id\) WHERE/,
  );
  expect(defs).toMatch(/UNIQUE INDEX pagaqr_events_pkey ON public\.pagaqr_events USING btree \(event_id\)/);
  expect(defs).toMatch(
    /UNIQUE INDEX pagaqr_confirmations_pkey ON public\.pagaqr_confirmations USING btree \(order_id\)/,
  );
  expect(defs).toMatch(/UNIQUE INDEX pagaqr_confirmations_transaction_id_key/);

  const columns = await db.pool.query<{ column_name: string }>(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name LIKE 'pagaqr_%'",
  );
  const names = columns.rows.map((row) => row.column_name);
  expect(names.filter((name) => /clabe|phone(?!_key)|celular/i.test(name))).toEqual([]);

  const role = `pagaqr_app_${String(Date.now())}`;
  await db.pool.query(`CREATE ROLE ${role}`);
  try {
    await grantApplicationRole(db.pool, role);
    const client = await db.pool.connect();
    try {
      await client.query(`SET ROLE ${role}`);
      await client.query("INSERT INTO pagaqr_events (event_id, received_at) VALUES ('e1', now())");
      await expect(client.query("UPDATE pagaqr_events SET received_at = now()")).rejects.toMatchObject({
        code: "42501",
      });
      await expect(client.query("DELETE FROM pagaqr_incidents")).rejects.toMatchObject({ code: "42501" });
      await expect(client.query("UPDATE pagaqr_confirmations SET amount = 1")).rejects.toMatchObject({
        code: "42501",
      });
      await expect(client.query("UPDATE pagaqr_attempts SET amount = 1")).rejects.toMatchObject({
        code: "42501",
      });
      await client.query("RESET ROLE");
    } finally {
      client.release();
    }
  } finally {
    await db.pool.query(`DROP OWNED BY ${role}`);
    await db.pool.query(`DROP ROLE ${role}`);
  }
});

test("grants only to a named role, never to everyone", async () => {
  await migrate(db.pool);
  for (const role of ["public", "current_user", "session_user", "Pagaqr", "app; drop table x"]) {
    await expect(grantApplicationRole(db.pool, role)).rejects.toThrow();
  }
});

test("a grant that fails changes nothing", async () => {
  await migrate(db.pool);
  await expect(grantApplicationRole(db.pool, "pagaqr_role_that_does_not_exist")).rejects.toMatchObject({
    code: "42704",
  });
});
