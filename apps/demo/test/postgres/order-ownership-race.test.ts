import { randomUUID } from "node:crypto";
import { migrate } from "@pagaqr/postgres";
import { expect, test } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { buyerSessionCookie, buyerSessionHash, newBuyerSession } from "../../src/store/buyer-session";
import { createOrderRoutes } from "../../src/store/order-routes";
import { createOrderService } from "../../src/store/order-service";
import { createPostgresOrderRepository, migrateStore } from "../../src/store/postgres-orders";
import { blockBuyerAccess, rectifyBuyerLink } from "../../src/store/privacy-blocks";
import { fixtureCatalog } from "../fixtures/catalog";
import { openOrder } from "../support/order-repository-contract";

async function editDuringAssociationChange(change: "block" | "rectify") {
  const db = await isolatedDatabase();
  try {
    await migrate(db.pool);
    await migrateStore(db.pool);
    const repo = createPostgresOrderRepository(db.pool);
    const order = openOrder();
    const former = newBuyerSession();
    const current = newBuyerSession();
    const verifiedOwner = buyerSessionHash(former);
    await repo.insert(order, verifiedOwner);
    const entered = Promise.withResolvers<void>();
    const proceed = Promise.withResolvers<void>();
    let intercept = true;
    const routes = createOrderRoutes(
      createOrderService(
        {
          ...repo,
          async replace(...args: Parameters<typeof repo.replace>) {
            if (intercept) {
              intercept = false;
              entered.resolve();
              await proceed.promise;
            }
            return repo.replace(...args);
          },
        },
        fixtureCatalog(),
      ),
    );
    const edit = (session: string, orderId = order.id) =>
      routes.PATCH(
        new Request("http://localhost/api/store/orders/" + orderId, {
          method: "PATCH",
          headers: {
            Origin: "http://localhost",
            "content-type": "application/json",
            Cookie: buyerSessionCookie(session, false).split(";")[0] ?? "",
          },
          body: JSON.stringify({ items: [{ productId: "p-taza", quantity: 2 }] }),
        }),
        { params: Promise.resolve({ orderId }) },
      );
    const pending = edit(former);
    try {
      await Promise.race([
        entered.promise,
        pending.then(() => {
          throw new Error("The test edit did not reach the write barrier");
        }),
      ]);
      const at = new Date("2026-12-04T12:00:00Z");
      const decision = { orderId: order.id, verifiedOwner, caseId: randomUUID(), at };
      if (change === "block") {
        expect(await blockBuyerAccess(db.pool, { ...decision, until: new Date(at.getTime() + 60_000) })).toBe(
          true,
        );
      } else {
        expect(
          await rectifyBuyerLink(db.pool, { ...decision, correctedOwner: buyerSessionHash(current) }),
        ).toBe(true);
      }
      proceed.resolve();
      const denied = await pending;
      const missing = await edit(former, openOrder().id);
      expect(denied.status).toBe(404);
      expect(denied.status).toBe(missing.status);
      expect(await denied.text()).toBe(await missing.text());
      expect(await repo.get(order.id)).toEqual(order);
      if (change === "rectify") {
        expect((await edit(current)).status).toBe(200);
        expect(await repo.get(order.id)).toMatchObject({ version: 2 });
      }
    } finally {
      proceed.resolve();
      await pending.catch(() => undefined);
    }
  } finally {
    await db.dispose();
  }
}

test("refuses an in-flight edit from a blocked buyer", async () => {
  await editDuringAssociationChange("block");
});

test("refuses an in-flight edit from the former buyer after rectification", async () => {
  await editDuringAssociationChange("rectify");
});
