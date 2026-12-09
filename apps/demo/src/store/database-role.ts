import type { Pool } from "pg";

export class StoreDatabaseNotReady extends Error {
  constructor(readonly code: "database_schema_unprepared" | "database_role_overprivileged") {
    super(code);
  }
}

// Resolve in the same schema the adapters use. Checking effective privileges also catches inherited
// grants and database owners, even when the login itself is not named as the owner.
export async function assertApplicationDatabase(pool: Pool) {
  const result = await pool.query<{ prepared: boolean; restricted: boolean; operable: boolean }>(`
    WITH required(name) AS (
      VALUES ('store_orders'), ('pagaqr_migrations'), ('pagaqr_attempts'),
        ('pagaqr_confirmations'), ('pagaqr_events'), ('pagaqr_incidents'), ('pagaqr_fulfillments'),
        ('pagaqr_qr_material'), ('pagaqr_session_phones'), ('pagaqr_incident_resolutions'),
        ('pagaqr_order_timeline'), ('pagaqr_notice_receipts'), ('store_privacy_notices'), ('store_privacy_consents'), ('store_order_support')
    ), relations AS (
      SELECT c.oid, c.relname, c.relowner,
        CASE c.relname
          WHEN 'pagaqr_attempts' THEN ARRAY['state', 'charge_id', 'cancelled']
          WHEN 'pagaqr_fulfillments' THEN ARRAY['taken_at', 'lease_until', 'acknowledged_at']
          WHEN 'store_orders' THEN ARRAY['version', 'lines', 'total_centavos', 'cancelled', 'fulfilled_at']
          ELSE ARRAY[]::text[]
        END AS writable_columns,
        c.relname IN ('pagaqr_qr_material', 'pagaqr_session_phones') AS is_cache
      FROM required AS r JOIN pg_class AS c ON c.oid = to_regclass(r.name)
    )
    SELECT
      (SELECT count(*) FROM relations WHERE has_table_privilege(oid, 'SELECT'))
      = (SELECT count(*) FROM required) AND EXISTS (
        SELECT 1 FROM relations r JOIN pg_attribute col ON col.attrelid = r.oid
        WHERE r.relname = 'pagaqr_events' AND col.attname = 'receipt_sha256'
          AND col.attnum > 0 AND NOT col.attisdropped
      ) AS prepared,
      NOT (
        has_database_privilege(current_database(), 'CREATE') OR
        has_schema_privilege(current_schema(), 'CREATE') OR
        EXISTS (SELECT 1 FROM unnest(ARRAY['store_privacy_blocks', 'store_evidence_read_audit', 'store_privacy_use_stops', 'store_privacy_corrections', 'store_security_reviews', 'store_security_followups', 'store_privacy_requests', 'store_refund_reviews', 'store_payment_ledger_refs', 'store_consumer_claims', 'store_contract_defaults', 'store_privacy_cancellation_terms', 'store_privacy_cancellation_reviews']) AS private(name)
          WHERE has_table_privilege(to_regclass(private.name), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
             OR has_any_column_privilege(to_regclass(private.name), 'SELECT,INSERT,UPDATE,REFERENCES')) OR
        EXISTS (SELECT 1 FROM unnest(ARRAY['public.store_request_refund(uuid,text,timestamptz,bigint)', 'public.store_approve_refund(uuid,timestamptz)', 'public.store_record_refund_result(uuid,timestamptz,text,uuid)',
          'public.store_open_consumer_claim(uuid,text,text,text,uuid,uuid,timestamptz)', 'public.store_decide_consumer_claim(uuid,timestamptz,text,bigint)',
          'public.store_resolve_consumer_claim(uuid,timestamptz,uuid)', 'public.store_compensation_fits(text,bigint,bigint)']) AS private(signature)
          WHERE has_function_privilege(to_regprocedure(private.signature), 'EXECUTE')) OR
        EXISTS (
          SELECT 1 FROM pg_roles WHERE pg_has_role(oid, 'MEMBER') AND (
            rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication OR
            rolname = 'neon_superuser'
          )
        ) OR EXISTS (SELECT 1 FROM relations WHERE pg_has_role(relowner, 'MEMBER')) OR
        EXISTS (
          SELECT 1 FROM relations WHERE has_table_privilege(oid, 'TRUNCATE')
            OR (NOT is_cache AND has_table_privilege(oid, 'DELETE'))
        ) OR EXISTS (
          SELECT 1 FROM relations r JOIN pg_attribute col ON col.attrelid = r.oid
          WHERE col.attnum > 0 AND NOT col.attisdropped
            AND NOT r.is_cache
            AND col.attname::text <> ALL (r.writable_columns)
            AND has_column_privilege(r.oid, col.attnum, 'UPDATE')
        )
      ) AS restricted,
      NOT EXISTS (
        SELECT 1 FROM relations
        WHERE (relname <> 'pagaqr_migrations' AND NOT has_table_privilege(oid, 'INSERT'))
          OR (is_cache AND (NOT has_table_privilege(oid, 'UPDATE') OR NOT has_table_privilege(oid, 'DELETE')))
      ) AND NOT EXISTS (
        SELECT 1 FROM relations r, unnest(r.writable_columns) AS required_column(name)
        WHERE NOT EXISTS (
          SELECT 1 FROM pg_attribute col
          WHERE col.attrelid = r.oid AND col.attname = required_column.name
            AND col.attnum > 0 AND NOT col.attisdropped
            AND has_column_privilege(r.oid, col.attnum, 'UPDATE')
        )
      ) AND COALESCE(
        has_sequence_privilege(to_regclass('pagaqr_incidents_incident_id_seq'), 'USAGE'), false
      ) AS operable
  `);
  const status = result.rows[0];
  if (!status?.prepared) throw new StoreDatabaseNotReady("database_schema_unprepared");
  if (!status.restricted) throw new StoreDatabaseNotReady("database_role_overprivileged");
  if (!status.operable) throw new StoreDatabaseNotReady("database_schema_unprepared");
}

export { STORE_POOL_LIMITS } from "./database-limits";
