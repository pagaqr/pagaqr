import { describePersistenceContract } from "@pagaqr/check/contracts/persistence";
import { readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { installedDatabase } from "./database.mjs";

// The migrations the installed package ships, read from the package itself: a new release
// with one more migration needs no edit here.
const shipped = readdirSync(new URL("../node_modules/@pagaqr/postgres/migrations/", import.meta.url))
  .filter((name) => /^\d{3}_[a-z0-9_]+\.sql$/.test(name))
  .sort();

test("applies every shipped migration using the installed adapter", async () => {
  const database = await installedDatabase();
  try {
    expect(shipped.length).toBeGreaterThan(0);
    expect(database.migrations).toEqual(shipped);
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
