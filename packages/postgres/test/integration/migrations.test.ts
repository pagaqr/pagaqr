import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test } from "vitest";
import { isolatedDatabase, type IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { grantApplicationRole, migrate } from "../../src/index.js";

// Every migration file, derived from the folder the runner reads: a new one needs no test edit.
const MIGRATIONS = readdirSync(new URL("../../migrations/", import.meta.url), { withFileTypes: true })
  .filter((entry) => !entry.isDirectory() && entry.name.toLowerCase().endsWith(".sql"))
  .map(({ name }) => name)
  .sort();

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
  const applied = await db.pool.query<{ name: string }>("SELECT name FROM pagaqr_migrations ORDER BY name");
  expect(applied.rows.map(({ name }) => name)).toEqual(MIGRATIONS);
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
    // The history is insert-only for the application, whatever the privilege.
    const history = [
      "pagaqr_events",
      "pagaqr_incidents",
      "pagaqr_confirmations",
      "pagaqr_incident_resolutions",
      "pagaqr_order_timeline",
    ];
    const granted = await db.pool.query<{ tbl: string; privilege: string; ok: boolean }>(
      `SELECT t AS tbl, p AS privilege, has_table_privilege($1, t, p) AS ok
       FROM unnest($2::text[]) AS t, unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) AS p`,
      [role, history],
    );
    expect(
      granted.rows
        .filter((row) => row.ok)
        .map((row) => `${row.tbl}:${row.privilege}`)
        .sort(),
    ).toEqual(history.map((tbl) => `${tbl}:INSERT`).sort());
    // A column-level grant escapes has_table_privilege: no history column may be updatable either.
    const columns = await db.pool.query<{ tbl: string }>(
      "SELECT t AS tbl FROM unnest($2::text[]) AS t WHERE has_any_column_privilege($1, t, 'UPDATE')",
      [role, history],
    );
    expect(columns.rows).toEqual([]);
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
    } finally {
      // A client that cannot drop the role is closed, never handed back to the pool.
      const reset = await client.query("RESET ROLE").then(
        () => true,
        () => false,
      );
      client.release(!reset);
    }
  } finally {
    await db.pool.query(`DROP OWNED BY ${role}`);
    await db.pool.query(`DROP ROLE ${role}`);
  }
});

test("keeps the order timeline insert-only for the application role", async () => {
  await migrate(db.pool);
  expect(await tables()).toContain("pagaqr_order_timeline");
  const role = `pagaqr_app_${String(Date.now())}`;
  await db.pool.query(`CREATE ROLE ${role}`);
  try {
    await grantApplicationRole(db.pool, role);
    const client = await db.pool.connect();
    try {
      await client.query(`SET ROLE ${role}`);
      await client.query(
        "INSERT INTO pagaqr_order_timeline (order_id, kind) VALUES ('cart', 'charge_issued')",
      );
      expect((await client.query("SELECT kind FROM pagaqr_order_timeline")).rows).toEqual([
        { kind: "charge_issued" },
      ]);
      for (const sql of [
        "UPDATE pagaqr_order_timeline SET occurred_at = now()",
        "DELETE FROM pagaqr_order_timeline",
        "TRUNCATE pagaqr_order_timeline",
      ]) {
        const denied = await client.query(sql).then(
          () => null,
          (error: unknown) => error,
        );
        expect(denied, sql).toMatchObject({ code: "42501" });
      }
    } finally {
      const reset = await client.query("RESET ROLE").then(
        () => true,
        () => false,
      );
      client.release(!reset);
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

test("a failed migration leaves nothing half applied", async () => {
  await db.pool.query("CREATE TABLE pagaqr_push_counters (clash integer)");
  await expect(migrate(db.pool)).rejects.toMatchObject({ code: "42P07" });
  const applied = async () =>
    (await db.pool.query<{ name: string }>("SELECT name FROM pagaqr_migrations ORDER BY name")).rows.map(
      (row) => row.name,
    );
  expect(await applied()).toEqual(["001_initial.sql"]);
  const phoneKey = await db.pool.query(
    "SELECT 1 FROM information_schema.columns WHERE table_name = 'pagaqr_attempts' AND column_name = 'phone_key'",
  );
  expect(phoneKey.rowCount).toBe(0);
  const other = await db.pool.connect();
  try {
    const lock = await other.query<{ ok: boolean }>("SELECT pg_try_advisory_lock(4718201) AS ok");
    expect(lock.rows[0]?.ok).toBe(true);
    await other.query("SELECT pg_advisory_unlock(4718201)");
  } finally {
    other.release();
  }
  await db.pool.query("DROP TABLE pagaqr_push_counters");
  await migrate(db.pool);
  expect(await applied()).toEqual(MIGRATIONS);
});

test("a migration that loses its connection reports it and frees the lock", async () => {
  await db.pool.query(`
    CREATE FUNCTION drop_migration() RETURNS event_trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM pg_terminate_backend(pg_backend_pid()); END $$;
    CREATE EVENT TRIGGER drop_migration ON ddl_command_end WHEN TAG IN ('CREATE TABLE')
      EXECUTE FUNCTION drop_migration();
  `);
  await expect(migrate(db.pool)).rejects.toThrow();
  await db.pool.query("DROP EVENT TRIGGER drop_migration");
  for (let i = 0; i < 4; i++) {
    const lock = await db.pool.query<{ ok: boolean }>("SELECT pg_try_advisory_lock(4718201) AS ok");
    expect(lock.rows[0]?.ok).toBe(true);
    await db.pool.query("SELECT pg_advisory_unlock(4718201)");
  }
  await migrate(db.pool);
  const applied = await db.pool.query<{ n: number }>("SELECT count(*)::int AS n FROM pagaqr_migrations");
  expect(applied.rows[0]?.n).toBe(MIGRATIONS.length);
});

test("a grant that loses its connection reports it and leaves the pool usable", async () => {
  await migrate(db.pool);
  const role = `pagaqr_app_${String(Date.now())}`;
  await db.pool.query(`CREATE ROLE ${role}`);
  await db.pool.query(`
    CREATE FUNCTION drop_grant() RETURNS event_trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM pg_terminate_backend(pg_backend_pid()); END $$;
    CREATE EVENT TRIGGER drop_grant ON ddl_command_end WHEN TAG IN ('GRANT')
      EXECUTE FUNCTION drop_grant();
  `);
  try {
    await expect(grantApplicationRole(db.pool, role)).rejects.toThrow();
    for (let i = 0; i < 4; i++) {
      expect((await db.pool.query<{ one: number }>("SELECT 1 AS one")).rows[0]?.one).toBe(1);
    }
  } finally {
    await db.pool.query("DROP EVENT TRIGGER drop_grant");
    await db.pool.query(`DROP OWNED BY ${role}`);
    await db.pool.query(`DROP ROLE ${role}`);
  }
});

test("carries in its code exactly the SQL of every migration file", async () => {
  const { MIGRATIONS: embedded } = await import("../../src/migrations.js");
  const folder = new URL("../../migrations/", import.meta.url);
  const files = readdirSync(folder)
    .filter((name) => /^\d{3}_[a-z0-9_]+\.sql$/.test(name))
    .sort();
  // Regenerate with `pnpm -C packages/postgres embed:migrations` after editing a migration.
  expect(embedded.map(({ name }) => name)).toEqual(files);
  for (const { name, sql } of embedded)
    expect(sql, name).toBe(readFileSync(new URL(name, folder), "utf8").replace(/\r\n/g, "\n"));
});

test("documents every migrated field of the payment event", async () => {
  await migrate(db.pool);
  const { rows } = await db.pool.query<{ column_name: string }>(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'pagaqr_events' ORDER BY ordinal_position",
  );
  const inventory = readFileSync(
    new URL("../../../../docs/compliance/inventario-de-datos.md", import.meta.url),
    "utf8",
  );
  const table = inventory.split(/\r?\n/).find((line) => line.startsWith("| `pagaqr_events` |"));
  const fields = table?.split("|")[2] ?? "";
  const documented = [...fields.matchAll(/`([^`]+)`/g)].map(([, name]) => name);
  expect(documented).toEqual(rows.map(({ column_name }) => column_name));
});

// Breaks with: dropping either trigger of 011, or allowing a transition out of 'paid' other than queuing the delivery.
test("the application role moves an attempt and a delivery only forward", async () => {
  await migrate(db.pool);
  await db.pool.query(
    `INSERT INTO pagaqr_attempts (attempt_id, order_id, order_version, amount, channel, state, charge_id, expires_at)
     VALUES ('att-paid', 'ord-paid', 1, 100, 'qr', 'paid', 'chg-1', now() + interval '10 minutes'),
            ('att-gone', 'ord-gone', 1, 100, 'qr', 'cancelled', NULL, now() + interval '10 minutes')`,
  );
  await db.pool.query("UPDATE pagaqr_attempts SET cancelled = true WHERE attempt_id = 'att-gone'");
  await db.pool.query(
    `INSERT INTO pagaqr_confirmations (order_id, attempt_id, transaction_id, amount, confirmed_at)
     VALUES ('ord-paid', 'att-paid', 'tx-1', 100, now())`,
  );
  await db.pool.query(
    `INSERT INTO pagaqr_fulfillments (order_id, transaction_id, amount, created_at, taken_at, acknowledged_at)
     VALUES ('ord-paid', 'tx-1', 100, now(), now(), now())`,
  );
  const role = `pagaqr_app_${String(Date.now())}`;
  await db.pool.query(`CREATE ROLE ${role}`);
  try {
    await grantApplicationRole(db.pool, role);
    const client = await db.pool.connect();
    try {
      await client.query(`SET ROLE ${role}`);
      for (const sql of [
        "UPDATE pagaqr_attempts SET state = 'charge_issued' WHERE attempt_id = 'att-paid'",
        "UPDATE pagaqr_attempts SET state = 'pending' WHERE attempt_id = 'att-paid'",
        "UPDATE pagaqr_attempts SET charge_id = 'chg-2' WHERE attempt_id = 'att-paid'",
        "UPDATE pagaqr_attempts SET charge_id = NULL WHERE attempt_id = 'att-paid'",
        "UPDATE pagaqr_attempts SET cancelled = false WHERE attempt_id = 'att-gone'",
        "UPDATE pagaqr_attempts SET state = 'charge_issued' WHERE attempt_id = 'att-gone'",
        "UPDATE pagaqr_fulfillments SET acknowledged_at = NULL WHERE order_id = 'ord-paid'",
        "UPDATE pagaqr_fulfillments SET taken_at = NULL WHERE order_id = 'ord-paid'",
      ]) {
        const refused = await client.query(sql).then(
          () => null,
          (error: unknown) => error,
        );
        expect(refused, sql).toMatchObject({ code: "23514" });
      }
      // Forward still works: the paid attempt queues its delivery and the lease can move.
      await client.query(
        "UPDATE pagaqr_attempts SET state = 'fulfillment_queued' WHERE attempt_id = 'att-paid'",
      );
      await client.query("UPDATE pagaqr_fulfillments SET lease_until = now() WHERE order_id = 'ord-paid'");
    } finally {
      const reset = await client.query("RESET ROLE").then(
        () => true,
        () => false,
      );
      client.release(!reset);
    }
  } finally {
    await db.pool.query(`DROP OWNED BY ${role}`);
    await db.pool.query(`DROP ROLE ${role}`);
  }
});
