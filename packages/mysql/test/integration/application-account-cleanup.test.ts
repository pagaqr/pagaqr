import { expect, test } from "vitest";
import { applicationAccountPersistence } from "./support/application-account.js";
import { isolatedDatabase } from "./support/database.js";

test("undoes the account and the database when preparing the application account fails", async () => {
  let created: { user: string; database: string } | undefined;
  const failure = new Error("grant refused");
  await expect(
    applicationAccountPersistence(async (pool, user) => {
      const [rows] = await pool.query("SELECT DATABASE() AS name");
      created = { user, database: (rows as { name: string }[])[0]?.name ?? "" };
      throw failure;
    }),
  ).rejects.toBe(failure);
  expect(created?.database).toMatch(/^pagaqr_test/);
  const probe = await isolatedDatabase();
  try {
    const [users] = await probe.pool.query("SELECT user FROM mysql.user WHERE user = ?", [created?.user]);
    const [schemas] = await probe.pool.query(
      "SELECT schema_name FROM information_schema.schemata WHERE schema_name = ?",
      [created?.database],
    );
    expect(users).toEqual([]);
    expect(schemas).toEqual([]);
  } finally {
    await probe.dispose();
  }
});
