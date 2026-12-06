import { randomBytes } from "node:crypto";
import * as postgres from "@pagaqr/postgres";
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
  const parent = pg.escapeIdentifier(role + "_parent");
  let createdParent = false;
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
    await db.pool.query(`GRANT USAGE ON SCHEMA public TO ${user}`);
    await db.pool.query(
      `GRANT SELECT ON ALL TABLES IN SCHEMA public TO ${user}; REVOKE ALL ON store_privacy_blocks, store_evidence_read_audit, store_privacy_use_stops, store_privacy_corrections, store_security_reviews, store_security_followups, store_privacy_requests, store_refund_reviews, store_payment_ledger_refs, store_consumer_claims, store_contract_defaults, store_privacy_cancellation_terms, store_privacy_cancellation_reviews FROM ${user}`,
    );
    const url = new URL(db.url);
    url.username = role;
    url.password = password;
    pool = new pg.Pool({ connectionString: url.href });
    await expect(assertApplicationDatabase(pool)).rejects.toMatchObject({
      code: "database_schema_unprepared",
    });
    await grantApplicationRole(db.pool, role);
    await db.pool.query(
      `GRANT INSERT ON store_orders, store_privacy_notices, store_privacy_consents, store_order_support TO ${user}`,
    );
    await db.pool.query(
      `GRANT UPDATE (version, lines, total_centavos, cancelled, fulfilled_at) ON store_orders TO ${user}`,
    );
    const repository = createPostgresOrderRepository(pool, assertApplicationDatabase);
    const order = openOrder();
    await expect(repository.insert(order)).resolves.toBe(true);
    await expect(repository.get(order.id)).resolves.toEqual(order);
    await db.pool.query(`REVOKE INSERT ON store_orders FROM ${user}`);
    await expect(assertApplicationDatabase(pool)).rejects.toMatchObject({
      code: "database_schema_unprepared",
    });
    await db.pool.query(`GRANT INSERT ON store_orders TO ${user}`);
    await db.pool.query(`REVOKE UPDATE (state) ON pagaqr_attempts FROM ${user}`);
    await expect(assertApplicationDatabase(pool)).rejects.toMatchObject({
      code: "database_schema_unprepared",
    });
    await db.pool.query(`GRANT UPDATE (state) ON pagaqr_attempts TO ${user}`);
    await db.pool.query(`REVOKE USAGE ON SEQUENCE pagaqr_incidents_incident_id_seq FROM ${user}`);
    await expect(assertApplicationDatabase(pool)).rejects.toMatchObject({
      code: "database_schema_unprepared",
    });
    await db.pool.query(`GRANT USAGE ON SEQUENCE pagaqr_incidents_incident_id_seq TO ${user}`);
    await db.pool.query(`GRANT UPDATE (amount) ON pagaqr_attempts TO ${user}`);
    await expect(assertApplicationDatabase(pool)).rejects.toMatchObject({
      code: "database_role_overprivileged",
    });
    await db.pool.query(`REVOKE UPDATE (amount) ON pagaqr_attempts FROM ${user}`);
    await db.pool.query(`GRANT DELETE ON pagaqr_fulfillments TO ${user}`);
    await expect(assertApplicationDatabase(pool)).rejects.toMatchObject({
      code: "database_role_overprivileged",
    });
    await db.pool.query(`REVOKE DELETE ON pagaqr_fulfillments FROM ${user}`);
    await db.pool.query(`GRANT UPDATE ON pagaqr_order_timeline TO ${user}`);
    await expect(assertApplicationDatabase(pool)).rejects.toMatchObject({
      code: "database_role_overprivileged",
    });
    await db.pool.query(`REVOKE UPDATE ON pagaqr_order_timeline FROM ${user}`);
    await db.pool.query(`CREATE ROLE ${parent}`);
    createdParent = true;
    await db.pool.query(`GRANT SELECT (buyer_session_hash) ON store_privacy_blocks TO ${parent}`);
    await db.pool.query(`GRANT ${parent} TO ${user}`);
    await expect(assertApplicationDatabase(pool)).rejects.toMatchObject({
      code: "database_role_overprivileged",
    });
    await db.pool.query(`REVOKE ${parent} FROM ${user}`);
    await expect(assertApplicationDatabase(pool)).resolves.toBeUndefined();

    await db.pool.query(`GRANT EXECUTE ON FUNCTION store_approve_refund(uuid,timestamptz) TO ${user}`);
    await expect(assertApplicationDatabase(pool)).rejects.toMatchObject({
      code: "database_role_overprivileged",
    });
    await db.pool.query(`REVOKE EXECUTE ON FUNCTION store_approve_refund(uuid,timestamptz) FROM ${user}`);
    await db.pool.query(`GRANT SELECT ON store_consumer_claims TO ${user}`);
    await expect(assertApplicationDatabase(pool)).rejects.toMatchObject({
      code: "database_role_overprivileged",
    });
    await db.pool.query(`REVOKE SELECT ON store_consumer_claims FROM ${user}`);
    await db.pool.query("ALTER TABLE pagaqr_events DROP COLUMN receipt_sha256");
    await expect(assertApplicationDatabase(pool)).rejects.toMatchObject({
      code: "database_schema_unprepared",
    });
  } finally {
    try {
      await pool?.end();
      if (created) await db.pool.query(`DROP OWNED BY ${user}`);
      if (createdParent) await db.pool.query(`DROP OWNED BY ${parent}`);
    } finally {
      if (created) await db.pool.query(`DROP ROLE ${user}`);
      if (createdParent) await db.pool.query(`DROP ROLE ${parent}`);
      await db.dispose();
    }
  }
});

test("rejects a role shared by every user before accepting a schema owner command", () => {
  const assertApplicationRoleName = Reflect.get(postgres, "assertApplicationRoleName") as
    ((role: string) => void) | undefined;
  expect(typeof assertApplicationRoleName).toBe("function");
  for (const name of ["public", "current_user", "pg_read_all_data", "neon_superuser"])
    expect(() => assertApplicationRoleName?.(name)).toThrow("plain lowercase name of its own");
  expect(() => assertApplicationRoleName?.("fixture_store_app")).not.toThrow();
});
