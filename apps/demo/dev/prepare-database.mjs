// Prepares the demo's database with the role that owns it: the SDK's migrations, the store's table and the grants
// of the role the store connects with. It runs once per deployment, before the store starts, and is safe to repeat.
import { createJiti } from "jiti";
import { grantApplicationRole, migrate } from "@pagaqr/postgres";
import pg from "pg";

const ROLE = /^[a-z_][a-z0-9_]{0,62}$/;

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name}: missing`);
  return value;
}

async function main() {
  const ownerUrl = required("PAGAQR_OWNER_DATABASE_URL");
  const role = required("PAGAQR_APP_ROLE");
  const password = required("PAGAQR_APP_ROLE_PASSWORD");
  if (!ROLE.test(role)) throw new Error("PAGAQR_APP_ROLE: invalid");
  const jiti = createJiti(import.meta.url);
  const { migrateStore } = await jiti.import("../src/store/postgres-orders.ts");
  const pool = new pg.Pool({ connectionString: ownerUrl, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    await migrate(pool);
    await migrateStore(pool);
    const client = await pool.connect();
    try {
      const name = client.escapeIdentifier(role);
      const secret = client.escapeLiteral(password);
      const { rowCount } = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
      // Only a login: no superuser, no schema of its own, nothing it could grant to others.
      const options = `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD ${secret}`;
      await client.query(`${rowCount === 0 ? "CREATE" : "ALTER"} ROLE ${name} WITH ${options}`);
      await client.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC, ${name}`);
      await client.query(`GRANT SELECT, INSERT ON store_orders TO ${name}`);
      // An order changes only over an unpaid version, and its delivery is stamped once.
      await client.query(
        `GRANT UPDATE (version, lines, total_centavos, cancelled, fulfilled_at) ON store_orders TO ${name}`,
      );
    } finally {
      client.release();
    }
    await grantApplicationRole(pool, role);
    process.stdout.write(JSON.stringify({ event: "database_prepared" }) + "\n");
  } finally {
    await pool.end();
  }
}

void main().catch((cause) => {
  // The message names a variable at most; a driver error may carry the URL, so only its kind is printed.
  const known = cause instanceof Error && /^PAGAQR_[A-Z_]+: (missing|invalid)$/.test(cause.message);
  process.stderr.write(
    JSON.stringify({ event: "database_not_prepared", reason: known ? cause.message : "failed" }) + "\n",
  );
  process.exitCode = 1;
});
