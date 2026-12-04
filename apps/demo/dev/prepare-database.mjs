import { assertApplicationRoleName, grantApplicationRole, migrate } from "@pagaqr/postgres";
import pg from "pg";
import { databaseProfile } from "../src/store/database-profile.ts";
import { migrateStore } from "../src/store/store-schema.ts";

const databaseUrl = process.env["PAGAQR_MIGRATOR_DATABASE_URL"];
const role = process.env["PAGAQR_APPLICATION_ROLE"];

async function prepare() {
  const profile = databaseProfile(databaseUrl ?? "", process.env);
  if (!profile || !role) {
    throw new Error("Check the migrator database URL and application role");
  }

  assertApplicationRoleName(role);
  const pool = new pg.Pool({ connectionString: profile.url, connectionTimeoutMillis: 5_000 });
  try {
    const owner = await pool.query("SELECT current_user AS name");
    if (owner.rows[0]?.name === role) throw new Error("Use a separate schema owner");
    await migrate(pool);
    await migrateStore(pool);
    await grantApplicationRole(pool, role);
    const to = pg.escapeIdentifier(role);
    await pool.query(`GRANT USAGE ON SCHEMA public TO ${to}`);
    await pool.query(
      `GRANT SELECT, INSERT ON store_orders, store_privacy_notices, store_privacy_consents, store_order_support TO ${to}`,
    );
    await pool.query(
      `GRANT UPDATE (version, lines, total_centavos, cancelled, fulfilled_at) ON store_orders TO ${to}`,
    );
    console.info("Store and payment schema prepared for the application role");
  } finally {
    await pool.end();
  }
}

prepare().catch(() => {
  console.error("Database preparation failed. Check ownership, grants and TLS configuration.");
  process.exitCode = 1;
});
