import type { Pool } from "pg";
import { checkout } from "./client.js";
import { MIGRATIONS } from "./migrations.js";

// Any constant works: it only has to be the same for every instance that migrates this database.
const LOCK_KEY = 4_718_201;

/**
 * Applies, in order and once each, the migrations of `migrations/`, carried in the package's code so no bundler or
 * serverless host has to ship the folder. Each one runs in its own transaction, and an advisory lock keeps two
 * instances from migrating the same database at once.
 */
export async function migrate(pool: Pool): Promise<void> {
  const { client, done } = await checkout(pool);
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
    await client.query(
      "CREATE TABLE IF NOT EXISTS pagaqr_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const previous = await client.query<{ name: string }>("SELECT name FROM pagaqr_migrations");
    const applied = new Set(previous.rows.map((row) => row.name));
    for (const { name, sql } of MIGRATIONS) {
      if (applied.has(name)) continue;
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO pagaqr_migrations (name) VALUES ($1)", [name]);
        await client.query("COMMIT");
      } catch (error) {
        // A failed ROLLBACK must not hide why the migration failed.
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      }
    }
  } finally {
    const unlocked = await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]).then(
      () => true,
      () => false,
    );
    // A session that may still hold the lock is closed, never handed back to the pool.
    done(!unlocked);
  }
}
