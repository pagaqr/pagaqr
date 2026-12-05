// MongoDB: the SDK's collections and the store's order collection in the same database of a replica set.
import { createMongoPersistence, grantApplicationAccount, migrate } from "@pagaqr/mongodb";
import { MongoClient, MongoServerError, type Db } from "mongodb";
import type { OrderId } from "pagaqr";
import { hashSession, newOrderKeys, snapshotOf, type Orders } from "../orders.ts";
import type { Engine } from "./engine.ts";

interface OrderDocument {
  _id: string;
  sessionHash: string;
  totalCentavos: number;
  createdAt: Date;
  fulfilledAt: Date | null;
}

const ORDERS = "shop_orders";
const ORDERS_ROLE = "shop_orders_application";

export function openMongo(url: string): Engine {
  const client = new MongoClient(url, { serverSelectionTimeoutMS: 5_000, maxPoolSize: 5 });
  const db = client.db();
  const collection = db.collection<OrderDocument>(ORDERS);
  const orders: Orders = {
    async create(total) {
      const { id, session } = newOrderKeys();
      await collection.insertOne({
        _id: id,
        sessionHash: hashSession(session),
        totalCentavos: total,
        createdAt: new Date(),
        fulfilledAt: null,
      });
      return { id, session };
    },
    async ownedBy(id, session) {
      if (!session) return false;
      return (
        (await collection.countDocuments({ _id: id, sessionHash: hashSession(session) }, { limit: 1 })) === 1
      );
    },
    async snapshot(id: OrderId) {
      const order = await collection.findOne({ _id: id });
      return order ? snapshotOf(id, order.totalCentavos) : undefined;
    },
    async markFulfilled(id) {
      const result = await collection.updateOne(
        { _id: id, fulfilledAt: null },
        { $set: { fulfilledAt: new Date() } },
      );
      return result.modifiedCount === 1;
    },
  };
  return {
    persistence: createMongoPersistence(db),
    orders,
    ping: async () => void (await db.command({ ping: 1 })),
  };
}

/** Creates a role, or updates it when it already exists. */
async function upsertRole(db: Db, role: string, privileges: object[]) {
  try {
    await db.command({ createRole: role, privileges, roles: [] });
  } catch (cause) {
    if (!(cause instanceof MongoServerError && cause.code === 51002)) throw cause;
    await db.command({ updateRole: role, privileges, roles: [] });
  }
}

/** Prepares the database with the owner user; with a password it also creates the application user. */
export async function prepareMongo(ownerUrl: string, user: string, password: string | undefined) {
  const client = new MongoClient(ownerUrl, { serverSelectionTimeoutMS: 5_000 });
  try {
    const db = client.db();
    if (password) {
      try {
        await db.command({ createUser: user, pwd: password, roles: [] });
      } catch (cause) {
        // 51003: the user already exists; its password is the operator's, not this script's.
        if (!(cause instanceof MongoServerError && cause.code === 51003)) throw cause;
      }
    }
    await migrate(db);
    await grantApplicationAccount(db, user);
    const orders = { db: db.databaseName, collection: ORDERS };
    await upsertRole(db, ORDERS_ROLE, [{ resource: orders, actions: ["find", "insert", "update"] }]);
    await db.command({ grantRolesToUser: user, roles: [ORDERS_ROLE] });
  } finally {
    await client.close();
  }
}
