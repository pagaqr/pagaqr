import { describePersistenceContract } from "@pagaqr/check/contracts/persistence";
import { createMysqlPersistence, grantApplicationAccount, migrate } from "../../src/index.js";
import { createAccount, dropAccount, isolatedDatabase } from "./support/database.js";

// The MySQL adapter honours every persistence guarantee, against a real database per test.
describePersistenceContract("mysql", async () => {
  const db = await isolatedDatabase();
  await migrate(db.pool);
  return { persistence: createMysqlPersistence(db.pool), dispose: () => db.dispose() };
});

// The same guarantees with the application account the store deploys: it has every privilege the
// adapter uses, and nothing more is needed. The tables stay owned by the account that prepared them.
describePersistenceContract("mysql as the application account", async () => {
  const db = await isolatedDatabase();
  await migrate(db.pool);
  const { user, password } = await createAccount(db.pool);
  await grantApplicationAccount(db.pool, user);
  const appPool = db.connect(user, password);
  const [rows] = await appPool.query("SELECT CURRENT_USER() AS who");
  const who = (rows as { who: string }[])[0]?.who;
  if (who !== `${user}@%`) throw new Error("The pool is not connected as the application account");
  return {
    persistence: createMysqlPersistence(appPool),
    dispose: async () => {
      await appPool.end();
      await dropAccount(db.pool, user);
      await db.dispose();
    },
  };
});
