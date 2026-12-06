import pg from "pg";
import { migrate } from "../../postgres/src/migrate.js";
import { grantApplicationRole } from "../../postgres/src/roles.js";
import { checkout } from "../../postgres/src/client.js";
import { assertApplicationDatabase } from "../../../apps/demo/src/store/database-role.js";
import { grantStoreApplicationRole, migrateStore } from "../../../apps/demo/src/store/store-schema.js";
export { verifyDeployment } from "../../../apps/demo/dev/verificar-despliegue.mjs";

function pool(connectionString) {
  const database = new pg.Pool({
    connectionString,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 30_000,
    lock_timeout: 10_000,
    enableChannelBinding: true,
  });
  database.on("error", () => undefined);
  return database;
}

export async function ready(applicationUrl) {
  const app = pool(applicationUrl);
  try {
    await assertApplicationDatabase(app);
    return true;
  } catch {
    return false;
  } finally {
    await app.end();
  }
}

export async function prepare(ownerUrl, applicationUrl) {
  const owner = pool(ownerUrl);
  const app = pool(applicationUrl);
  const url = new URL(applicationUrl);
  const role = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);
  if (!/^pagaqr_app_[0-9a-f]{20}$/.test(role) || !/^[0-9a-f]{64}$/.test(password))
    throw new Error("Invalid generated application role");
  try {
    const { client, done } = await checkout(owner);
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [role]);
      const existing = await client.query(
        "SELECT current_user = $1 AS same_owner, EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1) AS available",
        [role],
      );
      if (existing.rows[0]?.same_owner) throw new Error("Use a separate database owner");
      if (!existing.rows[0]?.available) {
        await client.query(
          "CREATE ROLE " + pg.escapeIdentifier(role) + " LOGIN PASSWORD " + pg.escapeLiteral(password),
        );
      } else {
        await app.query("SELECT 1");
      }
      await client.query("COMMIT");
    } catch (cause) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw cause;
    } finally {
      done();
    }
    await migrate(owner);
    await migrateStore(owner);
    await grantApplicationRole(owner, role);
    await grantStoreApplicationRole(owner, role);
    await assertApplicationDatabase(app);
  } finally {
    await Promise.all([owner.end(), app.end()]);
  }
}
