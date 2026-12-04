import { randomBytes } from "node:crypto";
import { grantApplicationRole, migrate } from "@pagaqr/postgres";
import pg from "pg";
import { expect, test } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { assertApplicationDatabase } from "../../src/store/database-role";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";
import { openOrder } from "../support/order-repository-contract";

test("starts with an authorized application role and refuses the schema owner", async () => {
  const db = await isolatedDatabase();
  const role = "app_" + randomBytes(6).toString("hex");
  const password = randomBytes(24).toString("hex");
  const user = pg.escapeIdentifier(role);
  let pool: pg.Pool | undefined;
  let created = false;
  try {
    await expect(assertApplicationDatabase(db.pool)).rejects.toMatchObject({
      code: "database_schema_unprepared",
    });
    await migrate(db.pool);
    await migrateStore(db.pool);
    await expect(assertApplicationDatabase(db.pool)).rejects.toMatchObject({
      code: "database_role_overprivileged",
    });
    await db.pool.query(`CREATE ROLE ${user} LOGIN PASSWORD ${pg.escapeLiteral(password)}`);
    created = true;
    await grantApplicationRole(db.pool, role);
    await db.pool.query(`GRANT SELECT, INSERT ON store_orders, store_privacy_notices TO ${user}`);
    const url = new URL(db.url);
    url.username = role;
    url.password = password;
    pool = new pg.Pool({ connectionString: url.href });
    const repository = createPostgresOrderRepository(pool, assertApplicationDatabase);
    const order = openOrder();
    await expect(repository.insert(order)).resolves.toBe(true);
    await expect(repository.get(order.id)).resolves.toEqual(order);
    await db.pool.query(`GRANT UPDATE ON pagaqr_order_timeline TO ${user}`);
    await expect(assertApplicationDatabase(pool)).rejects.toMatchObject({
      code: "database_role_overprivileged",
    });
  } finally {
    try {
      await pool?.end();
      if (created) await db.pool.query(`DROP OWNED BY ${user}`);
    } finally {
      if (created) await db.pool.query(`DROP ROLE ${user}`);
      await db.dispose();
    }
  }
});
