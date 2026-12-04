import type { Pool } from "pg";

export class StoreDatabaseNotReady extends Error {
  constructor(readonly code: "database_schema_unprepared" | "database_role_overprivileged") {
    super(code);
  }
}

// Resolve in the same schema the adapters use. Checking effective privileges also catches inherited
// grants and database owners, even when the login itself is not named as the owner.
export async function assertApplicationDatabase(pool: Pool) {
  const result = await pool.query<{ prepared: boolean; restricted: boolean }>(`
    WITH required(name) AS (
      VALUES ('store_orders'), ('pagaqr_migrations'), ('pagaqr_attempts'),
        ('pagaqr_confirmations'), ('pagaqr_events'), ('pagaqr_incidents'), ('pagaqr_fulfillments'),
        ('pagaqr_qr_material'), ('pagaqr_session_phones'), ('pagaqr_incident_resolutions'),
        ('pagaqr_order_timeline'), ('pagaqr_notice_receipts'), ('store_privacy_notices')
    ), relations AS (
      SELECT c.oid, c.relname, c.relowner
      FROM required AS r JOIN pg_class AS c ON c.oid = to_regclass(r.name)
    ), history AS (
      SELECT oid FROM relations WHERE relname IN (
        'pagaqr_confirmations', 'pagaqr_events', 'pagaqr_incidents',
        'pagaqr_order_timeline', 'pagaqr_incident_resolutions', 'pagaqr_migrations',
        'pagaqr_notice_receipts', 'store_privacy_notices'
      )
    )
    SELECT
      (SELECT count(*) FROM relations WHERE has_table_privilege(oid, 'SELECT'))
      = (SELECT count(*) FROM required) AS prepared,
      NOT (
        has_database_privilege(current_database(), 'CREATE') OR
        has_schema_privilege(current_schema(), 'CREATE') OR
        EXISTS (
          SELECT 1 FROM pg_roles WHERE pg_has_role(oid, 'MEMBER') AND (
            rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication OR
            rolname = 'neon_superuser'
          )
        ) OR EXISTS (SELECT 1 FROM relations WHERE pg_has_role(relowner, 'MEMBER')) OR
        EXISTS (
          SELECT 1 FROM history WHERE has_table_privilege(oid, 'DELETE, TRUNCATE')
            OR has_any_column_privilege(oid, 'UPDATE')
        )
      ) AS restricted
  `);
  const status = result.rows[0];
  if (!status?.prepared) throw new StoreDatabaseNotReady("database_schema_unprepared");
  if (!status.restricted) throw new StoreDatabaseNotReady("database_role_overprivileged");
}
