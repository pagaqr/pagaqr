import { describePersistenceContract } from "@pagaqr/check/contracts/persistence";
import { expect, test } from "vitest";
import { installedDatabase } from "./database.mjs";

test("applies both shipped migrations using the installed adapter", async () => {
  const database = await installedDatabase();
  try {
    expect(database.migrations).toEqual(["001_initial.sql", "002_lifecycle.sql"]);
  } finally {
    await database.dispose();
  }
});

describePersistenceContract("installed PostgreSQL as the application role", async () => {
  const database = await installedDatabase();
  try {
    const { persistence } = await database.application();
    return { persistence, dispose: database.dispose };
  } catch (error) {
    await database.dispose();
    throw error;
  }
});
