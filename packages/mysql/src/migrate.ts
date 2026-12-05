import type { Pool } from "mysql2/promise";
import { select } from "./client.js";
import { MIGRATIONS } from "./schema.js";

// Any name works: it only has to be the same for every instance that prepares this database.
const LOCK = "pagaqr_migrate";

/**
 * Prepares the schema with the account that owns it, never with the application's. Applies each
 * migration once, in order; a named server lock keeps two instances from preparing the same
 * database at once. MySQL commits DDL statement by statement, so each statement is idempotent and a
 * preparation that stopped halfway is finished by running it again. Refuses a session that would
 * silently truncate an identifier, which could merge two orders into one.
 */
export async function migrate(pool: Pool): Promise<void> {
  const db = await pool.getConnection();
  let locked = false;
  try {
    const [lock] = await select<{ acquired: number | null }>(db, "SELECT GET_LOCK(?, 60) AS acquired", [
      LOCK,
    ]);
    if (Number(lock?.acquired) !== 1) throw new Error("Another instance is preparing the pagaqr schema");
    locked = true;
    const [mode] = await select<{ mode: string }>(db, "SELECT @@SESSION.sql_mode AS mode");
    if (!/\bSTRICT_(?:TRANS|ALL)_TABLES\b/.test(mode?.mode ?? ""))
      throw new Error("pagaqr needs a strict sql_mode: STRICT_TRANS_TABLES or STRICT_ALL_TABLES");
    await db.query(
      `CREATE TABLE IF NOT EXISTS pagaqr_migrations (
         name       VARCHAR(255) NOT NULL PRIMARY KEY,
         applied_at DATETIME(3)  NOT NULL DEFAULT (UTC_TIMESTAMP(3))
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin`,
    );
    const previous = await select<{ name: string }>(db, "SELECT name FROM pagaqr_migrations");
    const applied = new Set(previous.map((row) => row.name));
    for (const { name, statements } of MIGRATIONS) {
      if (applied.has(name)) continue;
      for (const statement of statements) await db.query(statement);
      await db.query("INSERT INTO pagaqr_migrations (name) VALUES (?)", [name]);
    }
  } finally {
    const released =
      !locked ||
      (await db.query("SELECT RELEASE_LOCK(?)", [LOCK]).then(
        () => true,
        () => false,
      ));
    // A session that may still hold the lock is closed, never handed back to the pool.
    if (released) db.release();
    else db.destroy();
  }
}
