import { randomBytes } from "node:crypto";
import { createPostgresPersistence, grantApplicationRole, migrate } from "@pagaqr/postgres";
import pg from "pg";

export async function installedDatabase() {
  const url = new URL(process.env.PAGAQR_TEST_DATABASE_URL);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    !/^\/pagaqr_test[\w]*$/.test(url.pathname) ||
    url.search
  ) {
    throw new Error("The installed shop needs a local, dedicated test database");
  }
  const suffix = randomBytes(8).toString("hex");
  const database = `pagaqr_test_${suffix}`;
  const role = `pagaqr_app_${suffix}`;
  const admin = new pg.Pool({ connectionString: url.href, max: 1 });
  url.pathname = "/" + database;
  let ownsDatabase = false;
  let ownsRole = false;
  let owner;
  let appPool;
  async function dispose() {
    try {
      await appPool?.end();
    } finally {
      try {
        await owner?.end();
        if (ownsDatabase) await admin.query(`DROP DATABASE ${database}`);
        if (ownsRole) await admin.query(`DROP ROLE ${role}`);
      } finally {
        await admin.end();
      }
    }
  }
  try {
    await admin.query(`CREATE DATABASE ${database}`);
    ownsDatabase = true;
    owner = new pg.Pool({ connectionString: url.href, max: 1 });
    await migrate(owner);
    const { rows } = await owner.query("SELECT name FROM pagaqr_migrations ORDER BY name");
    return {
      migrations: rows.map(({ name }) => name),
      async application() {
        await admin.query(`CREATE ROLE ${role}`);
        ownsRole = true;
        await grantApplicationRole(owner, role);
        appPool = new pg.Pool({ connectionString: url.href, max: 4, options: `-c role=${role}` });
        const user = await appPool.query("SELECT current_user");
        if (user.rows[0]?.current_user !== role) throw new Error("Expected the application role");
        return { pool: appPool, persistence: createPostgresPersistence(appPool) };
      },
      dispose,
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}
