import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { migrateStore } from "../../src/store/store-schema";

test("documents every storefront table, column and disposition criterion", async () => {
  const db = await isolatedDatabase();
  try {
    await migrateStore(db.pool);
    const { rows } = await db.pool.query<{ table_name: string; column_name: string }>(
      "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, column_name",
    );
    const deployed = Map.groupBy(rows, ({ table_name }) => table_name);
    const inventory = await readFile(
      new URL("../../../../docs/compliance/inventario-de-datos.md", import.meta.url),
      "utf8",
    );
    const described = new Map(
      inventory.split(/\r?\n/).flatMap((line) => {
        const [, table, columns, purpose, custody, disposition] = line.split("|").map((cell) => cell.trim());
        const tableName = /^`(store_[a-z_][a-z0-9_]*)`$/.exec(table ?? "")?.[1];
        if (!tableName) return [];
        const fields = [...(columns ?? "").matchAll(/`([a-z_][a-z0-9_]*)`/g)].map((m) => m[1]).sort();
        expect(purpose, tableName + " sensitivity and purpose").toBeTruthy();
        expect(custody, tableName + " access and custody").toBeTruthy();
        expect(disposition, tableName + " retention or disposition").toBeTruthy();
        return [[tableName, fields] as const];
      }),
    );
    expect(Object.fromEntries(described)).toEqual(
      Object.fromEntries(
        [...deployed].map(([table, columns]) => [
          table,
          columns.map(({ column_name }) => column_name).sort(),
        ]),
      ),
    );
  } finally {
    await db.dispose();
  }
});
