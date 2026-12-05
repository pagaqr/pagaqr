import { describePersistenceContract } from "@pagaqr/check/contracts/persistence";
import { createMongoPersistence, grantApplicationAccount, migrate } from "../../src/index.js";
import { createAccount, dropAccount, isolatedDatabase } from "./support/database.js";

// The MongoDB adapter honours every persistence guarantee, against a real replica set per test.
describePersistenceContract("mongodb", async () => {
  const isolated = await isolatedDatabase();
  await migrate(isolated.db);
  return { persistence: createMongoPersistence(isolated.db), dispose: () => isolated.dispose() };
});

// The same guarantees with the application user the store deploys: its role has every action the
// adapter uses, and nothing more is needed. The collections stay owned by the user that prepared them.
describePersistenceContract("mongodb as the application account", async () => {
  const isolated = await isolatedDatabase();
  await migrate(isolated.db);
  const { user, password } = await createAccount(isolated.db);
  await grantApplicationAccount(isolated.db, user);
  const app = isolated.connect(user, password);
  await app.connect();
  const db = app.db(isolated.name);
  const status = (await db.command({ connectionStatus: 1 })) as {
    authInfo?: { authenticatedUsers?: { user: string; db: string }[] };
  };
  const who = status.authInfo?.authenticatedUsers ?? [];
  if (who.length !== 1 || who[0]?.user !== user || who[0].db !== isolated.name)
    throw new Error("The client is not connected as the application account");
  return {
    persistence: createMongoPersistence(db),
    dispose: async () => {
      await app.close();
      await dropAccount(isolated.db, user);
      await isolated.dispose();
    },
  };
});
