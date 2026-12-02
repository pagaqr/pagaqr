import { randomBytes } from "node:crypto";
import { describePersistenceContract } from "@pagaqr/check/contracts/persistence";
import pg from "pg";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { createPostgresPersistence, grantApplicationRole, migrate } from "../../src/index.js";

// The Postgres adapter honours every persistence guarantee, against a real database per test.
describePersistenceContract("postgres", async () => {
  const db = await isolatedDatabase();
  await migrate(db.pool);
  return { persistence: createPostgresPersistence(db.pool), dispose: () => db.dispose() };
});

// The same guarantees with the application role the store deploys: it has every privilege the
// adapter uses, and nothing more is needed. The tables stay owned by the migration role.
describePersistenceContract("postgres as the application role", async () => {
  const db = await isolatedDatabase();
  await migrate(db.pool);
  const role = `pagaqr_app_${randomBytes(6).toString("hex")}`;
  await db.pool.query(`CREATE ROLE ${role}`);
  await grantApplicationRole(db.pool, role);
  // Every connection starts as the application role, before its first query.
  const appPool = new pg.Pool({ connectionString: db.url, max: 4, options: `-c role=${role}` });
  const user = await appPool.query<{ current_user: string }>("SELECT current_user");
  if (user.rows[0]?.current_user !== role)
    throw new Error("The pool is not connected as the application role");
  return {
    persistence: createPostgresPersistence(appPool),
    dispose: async () => {
      await appPool.end();
      await db.pool.query(`DROP OWNED BY ${role}`);
      await db.pool.query(`DROP ROLE ${role}`);
      await db.dispose();
    },
  };
});
