import type { Centavos, OrderId } from "pagaqr";
import { describe, expect, test } from "vitest";
import { checkDeployment, createMongoPersistence, migrate } from "../../src/index.js";
import { requireTransactionalDeployment } from "../../src/client.js";
import { assertTestTarget, clientFor, isolatedDatabase } from "./support/database.js";

const NO_REPLICA_SET = /needs a MongoDB replica set/;
const NO_PRIMARY = /needs a writable primary/;

describe("deployment", () => {
  test("accepts the writable primary of the test replica set", async () => {
    const isolated = await isolatedDatabase();
    try {
      await expect(checkDeployment(isolated.db)).resolves.toBeUndefined();
    } finally {
      await isolated.dispose();
    }
  });

  test("refuses a standalone server and a member that is not the primary", () => {
    expect(() => requireTransactionalDeployment({ isWritablePrimary: true })).toThrow(NO_REPLICA_SET);
    expect(() => requireTransactionalDeployment({ setName: "", isWritablePrimary: true })).toThrow(
      NO_REPLICA_SET,
    );
    expect(() =>
      requireTransactionalDeployment({ setName: "rs0", isWritablePrimary: false, secondary: true }),
    ).toThrow(NO_PRIMARY);
    expect(() => requireTransactionalDeployment({ setName: "rs0", arbiterOnly: true })).toThrow(NO_PRIMARY);
    expect(() => requireTransactionalDeployment({ setName: "rs0", isWritablePrimary: true })).not.toThrow();
    expect(() => requireTransactionalDeployment({ msg: "isdbgrid", isWritablePrimary: true })).not.toThrow();
  });

  test("explains that no primary answered, before preparing or writing anything", async () => {
    // A replica set whose primary cannot be reached: nothing listens on the port.
    const url = new URL(assertTestTarget(process.env["PAGAQR_TEST_MONGODB_URL"]).href);
    url.port = "1";
    // A client that failed to reach its deployment is closed: each step gets its own.
    const preparing = clientFor(url, { serverSelectionTimeoutMS: 500 });
    const writing = clientFor(url, { serverSelectionTimeoutMS: 500 });
    try {
      await expect(migrate(preparing.db("pagaqr_test_unreachable"))).rejects.toThrow(NO_PRIMARY);
      const reservation = createMongoPersistence(writing.db("pagaqr_test_unreachable")).reserveCharge({
        snapshot: { orderId: "ord-x" as OrderId, version: 1, total: 100 as Centavos, cancelled: false },
        channel: "qr",
        expiresAt: new Date("2026-12-02T12:10:00Z"),
        now: new Date("2026-12-02T12:00:00Z"),
      });
      await expect(reservation).rejects.toThrow(NO_PRIMARY);
    } finally {
      await preparing.close();
      await writing.close();
    }
  });
});
