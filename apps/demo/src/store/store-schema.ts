import type { Pool } from "pg";

// The store's own table, apart from the SDK's: the store owns its orders, the SDK only reads their snapshot.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS store_orders (
  order_id text PRIMARY KEY,
  version integer NOT NULL CHECK (version >= 1),
  lines jsonb NOT NULL,
  total_centavos bigint NOT NULL CHECK (total_centavos > 0),
  cancelled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- The SHA-256 of the buyer session that created the order; never the session itself.
ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS buyer_session_hash text;
-- When the store delivered the paid order; written once.
ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS fulfilled_at timestamptz;
-- When the store first made each privacy notice available for the order.
CREATE TABLE IF NOT EXISTS store_privacy_notices (
  order_id text NOT NULL REFERENCES store_orders(order_id),
  notice_version text NOT NULL,
  available_at timestamptz NOT NULL,
  PRIMARY KEY (order_id, notice_version)
);
REVOKE UPDATE, DELETE, TRUNCATE ON store_privacy_notices FROM PUBLIC`;

// One lock space per schema owner, so two instances never create the table at the same time.
const STORE_SCHEMA_LOCK = 4_718_301;

/** Creates the store's tables; run with the schema owner and serialize concurrent preparations. */
export async function migrateStore(pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [STORE_SCHEMA_LOCK]);
    await client.query(SCHEMA);
    await client.query("COMMIT");
  } catch (cause) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw cause;
  } finally {
    client.release();
  }
}
