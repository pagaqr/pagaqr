// Prepares the Compose stack's database: creates the application role with its synthetic password, then runs the
// same preparation a deployment runs (`prepare-database.mjs`). A hosted database gets its role from its provider;
// in Compose nobody else creates it.
import { assertApplicationRoleName } from "@pagaqr/postgres";
import pg from "pg";
import { databaseProfile } from "../src/store/database-profile.ts";

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name}: missing`);
  return value;
}

async function createRole() {
  const profile = databaseProfile(required("PAGAQR_MIGRATOR_DATABASE_URL"), process.env);
  if (!profile) throw new Error("PAGAQR_MIGRATOR_DATABASE_URL: invalid");
  const role = required("PAGAQR_APPLICATION_ROLE");
  const password = required("PAGAQR_APP_ROLE_PASSWORD");
  assertApplicationRoleName(role);
  const client = new pg.Client({ connectionString: profile.url, connectionTimeoutMillis: 5_000 });
  await client.connect();
  try {
    const name = client.escapeIdentifier(role);
    const { rowCount } = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
    // Only a login: no superuser, no schema of its own, nothing it could grant to others.
    const options = `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD ${client.escapeLiteral(password)}`;
    await client.query(`${rowCount === 0 ? "CREATE" : "ALTER"} ROLE ${name} WITH ${options}`);
    await client.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC, ${name}`);
  } finally {
    await client.end();
  }
}

createRole()
  .then(() => import("./prepare-database.mjs"))
  .catch((cause) => {
    // The message names a variable at most; a driver error may carry the URL, so only its kind is printed.
    const known = cause instanceof Error && /^PAGAQR_[A-Z_]+: (missing|invalid)$/.test(cause.message);
    process.stderr.write(
      JSON.stringify({ event: "database_not_prepared", reason: known ? cause.message : "failed" }) + "\n",
    );
    process.exitCode = 1;
  });
