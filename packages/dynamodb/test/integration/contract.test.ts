import { describePersistenceContract } from "@pagaqr/check/contracts/persistence";
import { afterAll } from "vitest";
import { createDynamoPersistence } from "../../src/index.js";
import { type IsolatedTable, isolatedPrefix, isolatedTable } from "./support/table.js";

// The DynamoDB adapter honours every persistence guarantee, against DynamoDB Local, with a table
// of its own per test.
describePersistenceContract("dynamodb", async () => {
  const table = await isolatedTable();
  return {
    persistence: createDynamoPersistence({ client: table.client, tableName: table.name }),
    dispose: () => table.dispose(),
  };
});

// The same guarantees for stores that share one table, each under its own key prefix, reading in
// pages of two items so every listing has to follow its pages to the end.
let shared: Promise<IsolatedTable> | undefined;
afterAll(async () => {
  await (await shared)?.dispose();
});
describePersistenceContract("dynamodb sharing a table, in small pages", async () => {
  shared ??= isolatedTable();
  const table = await shared;
  return {
    persistence: createDynamoPersistence({
      client: table.client,
      tableName: table.name,
      keyPrefix: isolatedPrefix(),
      pageSize: 2,
    }),
    dispose: async () => {},
  };
});
