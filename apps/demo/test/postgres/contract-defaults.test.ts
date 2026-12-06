import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { purgeContractDefaults, recordContractDefault } from "../../src/store/contract-defaults";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";
import { openOrder } from "../support/order-repository-contract";

test("purges only contract defaults at 72 calendar months after the recorded date", async () => {
  const db = await isolatedDatabase();
  try {
    await migrateStore(db.pool);
    const repository = createPostgresOrderRepository(db.pool);
    const closed = openOrder();
    const recent = openOrder();
    await repository.insert(closed);
    await repository.insert(recent);
    const reviewed = {
      caseId: randomUUID(),
      orderId: closed.id,
      occurredOn: "2024-02-29",
      reviewedOn: "2024-03-01",
    };
    const open = { ...reviewed, caseId: randomUUID(), orderId: recent.id, occurredOn: "2024-03-01" };
    await expect(recordContractDefault(db.pool, { ...reviewed, occurredOn: "2024-02-30" })).rejects.toThrow(
      "Expected a calendar date",
    );
    expect(await recordContractDefault(db.pool, { ...reviewed, reviewedOn: "2030-02-28" })).toBe(false);
    expect(await recordContractDefault(db.pool, reviewed)).toBe(true);
    expect(await recordContractDefault(db.pool, reviewed)).toBe(false);
    expect(await recordContractDefault(db.pool, open)).toBe(true);
    expect(await purgeContractDefaults(db.pool, "2030-02-27")).toBe(0);
    expect(await purgeContractDefaults(db.pool, "2030-02-28")).toBe(1);
    expect(await purgeContractDefaults(db.pool, "2030-02-28")).toBe(0);
    expect((await db.pool.query("SELECT case_id, purge_on::text FROM store_contract_defaults")).rows).toEqual(
      [{ case_id: open.caseId, purge_on: "2030-03-01" }],
    );
    expect(await repository.get(closed.id)).toEqual(closed);
    expect(await repository.get(recent.id)).toEqual(recent);
  } finally {
    await db.dispose();
  }
});
