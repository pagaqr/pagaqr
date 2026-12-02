import { readFile } from "node:fs/promises";
import type { Pool, PoolClient } from "pg";

export async function campaignTime(connection: Pool | PoolClient, clock?: () => number): Promise<number> {
  if (clock) return clock();
  const { rows } = await connection.query<{ at: Date }>("SELECT clock_timestamp() AS at");
  const at = rows[0]?.at;
  if (!at) throw new Error("Capture database clock is unavailable");
  return at.getTime();
}

export async function inTransaction<T>(pool: Pool, action: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query("BEGIN");
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (cause) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    throw cause;
  } finally {
    client.release(discard);
  }
}

export async function migrateCapture(pool: Pool): Promise<void> {
  await inTransaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(345927, 1)");
    await client.query("CREATE TABLE IF NOT EXISTS capture_migrations (name text PRIMARY KEY)");
    for (const name of ["001-capture.sql", "002-campaign.sql"]) {
      const { rowCount } = await client.query("SELECT 1 FROM capture_migrations WHERE name=$1", [name]);
      if (rowCount === 1) continue;
      await client.query(await readFile(new URL("../migrations/" + name, import.meta.url), "utf8"));
      await client.query("INSERT INTO capture_migrations (name) VALUES ($1)", [name]);
    }
  });
}
