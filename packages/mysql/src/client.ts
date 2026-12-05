import type { Pool, PoolConnection, QueryValues, ResultSetHeader } from "mysql2/promise";

export type Queryable = Pool | PoolConnection;

/** The rows of a read. Every value the adapter reads back is a string, a number or NULL. */
export async function select<T>(db: Queryable, sql: string, values: QueryValues = []): Promise<T[]> {
  const [rows] = await db.query(sql, values);
  return rows as T[];
}

/** The rows a write touched. */
export async function write(db: Queryable, sql: string, values: QueryValues = []): Promise<number> {
  const [result] = await db.query<ResultSetHeader>(sql, values);
  return result.affectedRows;
}

const DUPLICATE_KEY = 1062;
const DEADLOCK = 1213;
const errno = (error: unknown) =>
  typeof error === "object" && error !== null ? (error as { errno?: unknown }).errno : undefined;
export const isDuplicateKey = (error: unknown) => errno(error) === DUPLICATE_KEY;

// InnoDB resolves a deadlock by rolling back one whole transaction: nothing of it was applied, so
// running it again from the start is safe. Any other error is the operation's outcome.
const ATTEMPTS = 5;

/**
 * Runs one unit of work in a transaction of its own, on a connection taken from the pool. The
 * isolation is fixed at READ COMMITTED whatever the server's default: after waiting on a lock, a
 * read sees what the previous holder committed instead of a snapshot from before the wait.
 */
export async function inTransaction<T>(pool: Pool, work: (db: PoolConnection) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const db = await pool.getConnection();
    try {
      await db.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
      await db.query("START TRANSACTION");
      const result = await work(db);
      await db.query("COMMIT");
      db.release();
      return result;
    } catch (error) {
      // A failed ROLLBACK must not hide the original error, and the broken connection is closed.
      const rolledBack = await db.query("ROLLBACK").then(
        () => true,
        () => false,
      );
      if (rolledBack) db.release();
      else db.destroy();
      if (errno(error) === DEADLOCK && attempt < ATTEMPTS) continue;
      throw error;
    }
  }
}

/** A UTC instant as MySQL's DATETIME(3) literal: the column keeps no zone, so none is applied. */
export function toDatetime(at: Date): string {
  return at.toISOString().slice(0, 23).replace("T", " ");
}

/** The inverse of toDatetime, for a column read with CAST(... AS CHAR). */
export function fromDatetime(value: string): Date {
  return new Date(`${value.replace(" ", "T")}Z`);
}

/** The SQL that reads a DATETIME(3) column as its literal, independent of the pool's time zone. */
export const datetime = (column: string, alias: string) => `CAST(${column} AS CHAR) AS ${alias}`;
