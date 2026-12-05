// Prepares the database with the owner account, as a step of its own before the store starts: the SDK's tables, the
// store's order table and the application account's permissions. The store itself never prepares anything. With
// PAGAQR_APP_PASSWORD set, it also creates the application account when it does not exist yet.
import { grantApplicationAccount, migrate } from "@pagaqr/mysql";
import mysql from "mysql2/promise";
import { mysqlOptions } from "./config.ts";
import { ORDERS_TABLE } from "./orders.ts";

const ownerUrl = process.env["PAGAQR_MIGRATOR_DATABASE_URL"];
const account = process.env["PAGAQR_APPLICATION_ACCOUNT"];
if (!ownerUrl?.startsWith("mysql://") || !account) {
  process.stderr.write("Set PAGAQR_MIGRATOR_DATABASE_URL and PAGAQR_APPLICATION_ACCOUNT\n");
  process.exit(1);
}

async function main(owner: string, application: string): Promise<void> {
  const pool = mysql.createPool({ ...mysqlOptions(owner), connectionLimit: 1 });
  try {
    const password = process.env["PAGAQR_APP_PASSWORD"];
    if (password)
      await pool.query("CREATE USER IF NOT EXISTS ?@'%' IDENTIFIED BY ?", [application, password]);
    await migrate(pool);
    await pool.query(ORDERS_TABLE);
    await grantApplicationAccount(pool, application);
    const [[row]] = await pool.query<mysql.RowDataPacket[]>("SELECT DATABASE() AS db");
    await pool.query(`GRANT SELECT, INSERT, UPDATE ON \`${String(row?.["db"])}\`.shop_orders TO ?@'%'`, [
      application,
    ]);
    process.stdout.write("Store and payment schema prepared for the application account\n");
  } finally {
    await pool.end();
  }
}

void main(ownerUrl, account).catch((cause: unknown) => {
  process.stderr.write(`The preparation failed: ${cause instanceof Error ? cause.message : "unknown"}\n`);
  process.exitCode = 1;
});
