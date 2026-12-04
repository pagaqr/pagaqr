import type { Pool } from "pg";
import { checkout } from "./client.js";

const ROLE = /^[a-z_][a-z0-9_]{0,62}$/;
// Names that GRANT reads as everyone or as the caller, never as the application's own role.
const RESERVED = new Set([
  "public",
  "current_user",
  "session_user",
  "current_role",
  "user",
  "none",
  "neon_superuser",
]);

export function assertApplicationRoleName(role: string): void {
  if (!ROLE.test(role) || role.startsWith("pg_") || RESERVED.has(role)) {
    throw new Error("The application role must be a plain lowercase name of its own");
  }
}

/**
 * Grants the role the application connects with exactly what pagaqr needs. The history — notices,
 * incidents and confirmations — is insert-only for it, and it may update only the columns the
 * lifecycle moves: never an amount, an order or a transaction. The migrations run with the owner
 * of the tables; the application never should.
 */
export async function grantApplicationRole(pool: Pool, role: string): Promise<void> {
  assertApplicationRoleName(role);
  const { client, done } = await checkout(pool);
  const to = client.escapeIdentifier(role);
  try {
    await client.query("BEGIN");
    await client.query(`GRANT SELECT, INSERT ON pagaqr_attempts, pagaqr_fulfillments TO ${to}`);
    await client.query(`GRANT UPDATE (state, charge_id, cancelled) ON pagaqr_attempts TO ${to}`);
    await client.query(
      `GRANT UPDATE (taken_at, lease_until, acknowledged_at) ON pagaqr_fulfillments TO ${to}`,
    );
    await client.query(
      `GRANT SELECT, INSERT ON pagaqr_events, pagaqr_incidents, pagaqr_confirmations TO ${to}`,
    );
    // The routes' shared state is a cache, not history: the application keeps it current.
    await client.query(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON pagaqr_qr_material, pagaqr_session_phones TO ${to}`,
    );
    // A resolution is written once and never rewritten: the incident history stays as it was.
    await client.query(`GRANT SELECT, INSERT ON pagaqr_incident_resolutions TO ${to}`);
    await client.query(`GRANT SELECT, INSERT ON pagaqr_order_timeline, pagaqr_notice_receipts TO ${to}`);
    await client.query(`GRANT SELECT ON pagaqr_migrations TO ${to}`);
    await client.query(`GRANT USAGE, SELECT ON SEQUENCE pagaqr_incidents_incident_id_seq TO ${to}`);
    await client.query("COMMIT");
  } catch (error) {
    const rolledBack = await client.query("ROLLBACK").then(
      () => true,
      () => false,
    );
    done(!rolledBack);
    throw error;
  }
  done();
}
