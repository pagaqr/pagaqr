import { describePersistenceContract } from "@pagaqr/check/contracts/persistence";
import { createMysqlPersistence, migrate } from "../../src/index.js";
import { applicationAccountPersistence } from "./support/application-account.js";
import { isolatedDatabase } from "./support/database.js";

// The MySQL adapter honours every persistence guarantee, against a real database per test.
describePersistenceContract("mysql", async () => {
  const db = await isolatedDatabase();
  try {
    await migrate(db.pool);
  } catch (cause) {
    await db.dispose();
    throw cause;
  }
  return { persistence: createMysqlPersistence(db.pool), dispose: () => db.dispose() };
});

// The same guarantees with the application account the store deploys: it has every privilege the
// adapter uses, and nothing more is needed. The tables stay owned by the account that prepared them.
describePersistenceContract("mysql as the application account", () => applicationAccountPersistence());
