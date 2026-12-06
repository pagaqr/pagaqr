// MySQL: the SDK's tables and the store's order table in the same database.
import { createMysqlPersistence, grantApplicationAccount, migrate } from "@pagaqr/mysql";
import mysql, { type RowDataPacket } from "mysql2/promise";
import type { OrderId } from "pagaqr";
import { hashSession, newOrderKeys, snapshotOf, type Orders } from "../orders.ts";
import type { Engine } from "./engine.ts";

const ORDERS_TABLE = `CREATE TABLE IF NOT EXISTS shop_orders (
  id CHAR(22) NOT NULL PRIMARY KEY,
  session_hash CHAR(64) NOT NULL,
  total_centavos INT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  fulfilled_at DATETIME(3) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin`;

/**
 * Pool options for a mysql:// URL. On loopback the server's key may be fetched in clear (nothing sits on that path);
 * anywhere else the connection must carry TLS that verifies the server.
 */
function poolOptions(url: string) {
  const host = new URL(url).hostname;
  const loopback = host === "127.0.0.1" || host === "localhost" || host === "[::1]";
  return loopback
    ? { uri: url, allowPublicKeyRetrieval: true as const }
    : { uri: url, ssl: { rejectUnauthorized: true } };
}

export function openMysql(url: string): Engine {
  const pool = mysql.createPool({ ...poolOptions(url), connectionLimit: 5, connectTimeout: 5_000 });
  const orders: Orders = {
    async create(total) {
      const { id, session } = newOrderKeys();
      await pool.execute("INSERT INTO shop_orders (id, session_hash, total_centavos) VALUES (?, ?, ?)", [
        id,
        hashSession(session),
        total,
      ]);
      return { id, session };
    },
    async ownedBy(id, session) {
      if (!session) return false;
      const [rows] = await pool.execute<RowDataPacket[]>(
        "SELECT 1 FROM shop_orders WHERE id = ? AND session_hash = ?",
        [id, hashSession(session)],
      );
      return rows.length === 1;
    },
    async snapshot(id: OrderId) {
      const [rows] = await pool.execute<RowDataPacket[]>(
        "SELECT total_centavos FROM shop_orders WHERE id = ?",
        [id],
      );
      return rows.length === 1 ? snapshotOf(id, rows[0]?.["total_centavos"]) : undefined;
    },
    async markFulfilled(id) {
      const [result] = await pool.execute(
        "UPDATE shop_orders SET fulfilled_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND fulfilled_at IS NULL",
        [id],
      );
      return (result as { affectedRows: number }).affectedRows === 1;
    },
  };
  return {
    persistence: createMysqlPersistence(pool),
    orders,
    ping: async () => void (await pool.query("SELECT 1")),
  };
}

/** Prepares the database with the owner account; with a password it also creates the application account. */
export async function prepareMysql(ownerUrl: string, account: string, password: string | undefined) {
  const pool = mysql.createPool({ ...poolOptions(ownerUrl), connectionLimit: 1 });
  try {
    if (password) await pool.query("CREATE USER IF NOT EXISTS ?@'%' IDENTIFIED BY ?", [account, password]);
    await migrate(pool);
    await pool.query(ORDERS_TABLE);
    await grantApplicationAccount(pool, account);
    const [[row]] = await pool.query<RowDataPacket[]>("SELECT DATABASE() AS db");
    await pool.query(`GRANT SELECT, INSERT, UPDATE ON \`${String(row?.["db"])}\`.shop_orders TO ?@'%'`, [
      account,
    ]);
  } finally {
    await pool.end();
  }
}
