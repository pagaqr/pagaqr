import type { Pool } from "mysql2/promise";
import { select } from "./client.js";

const ACCOUNT = /^[a-z_][a-z0-9_]{0,31}$/;
const HOST = /^(?:%|[a-z0-9.%_-]{1,255})$/i;
// Accounts that belong to the server itself, never to one store's application.
const RESERVED = new Set(["root", "mysql.sys", "mysql.session", "mysql.infoschema"]);

/**
 * Grants the account the application connects with exactly what pagaqr needs, on the tables of the
 * pool's current database. The history — notices, incidents, confirmations, resolutions and the
 * timeline — is insert-only for it, and it may update only the columns the lifecycle moves: never
 * an amount, an order or a transaction. It gets no privilege to create, alter or drop anything:
 * preparing the schema is the owner's job. The account must already exist.
 */
export async function grantApplicationAccount(pool: Pool, user: string, host = "%"): Promise<void> {
  if (!ACCOUNT.test(user) || RESERVED.has(user))
    throw new Error("The application account must be a plain lowercase name of its own");
  if (!HOST.test(host)) throw new Error("The application account's host must be a plain host pattern");
  const db = await pool.getConnection();
  try {
    const [current] = await select<{ name: string | null }>(db, "SELECT DATABASE() AS name");
    if (!current?.name) throw new Error("The pool must be connected to the pagaqr database");
    const on = (table: string) => `${db.escapeId(current.name ?? "")}.${db.escapeId(table)}`;
    const to = `${db.escape(user)}@${db.escape(host)}`;
    const grants: readonly [string, string][] = [
      ["SELECT, INSERT, UPDATE (state, charge_id, cancelled)", "pagaqr_attempts"],
      ["SELECT, INSERT, UPDATE (taken_at, lease_until, acknowledged_at)", "pagaqr_fulfillments"],
      ["SELECT, INSERT", "pagaqr_events"],
      ["SELECT, INSERT", "pagaqr_incidents"],
      ["SELECT, INSERT", "pagaqr_confirmations"],
      ["SELECT, INSERT", "pagaqr_incident_resolutions"],
      ["SELECT, INSERT", "pagaqr_order_timeline"],
      // The lock rows carry no data: the upsert that takes one rewrites its key with itself.
      ["SELECT, INSERT, UPDATE (space)", "pagaqr_locks"],
      ["SELECT", "pagaqr_migrations"],
    ];
    for (const [privileges, table] of grants) await db.query(`GRANT ${privileges} ON ${on(table)} TO ${to}`);
  } finally {
    db.release();
  }
}
