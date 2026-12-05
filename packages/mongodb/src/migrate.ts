import type { Db, IndexDescription } from "mongodb";
import { checkDeployment, COLLECTIONS } from "./client.js";

const NAMESPACE_EXISTS = 48;
const ACTIVE = ["pending", "charge_issued", "charge_uncertain"];

interface Migration {
  readonly name: string;
  readonly indexes: Readonly<Record<string, readonly IndexDescription[]>>;
}

// The guarantees the database keeps whatever the application code does. Expiries are never a TTL
// index: an attempt expires by the clock the store passes in, and its history is never removed.
export const MIGRATIONS: readonly Migration[] = [
  {
    name: "001_initial",
    indexes: {
      [COLLECTIONS.attempts]: [
        // One attempt in flight per order: the field exists only while the attempt is active.
        {
          key: { activeOrderId: 1 },
          name: "pagaqr_attempts_one_active",
          unique: true,
          partialFilterExpression: { activeOrderId: { $type: "string" } },
        },
        {
          key: { chargeId: 1 },
          name: "pagaqr_attempts_charge",
          unique: true,
          partialFilterExpression: { chargeId: { $type: "string" } },
        },
        { key: { orderId: 1 }, name: "pagaqr_attempts_order" },
        { key: { phoneKey: 1, createdAt: 1 }, name: "pagaqr_attempts_phone_created" },
        { key: { createdAt: 1 }, name: "pagaqr_attempts_created" },
        {
          key: { state: 1 },
          name: "pagaqr_attempts_state",
          partialFilterExpression: { state: { $in: ACTIVE } },
        },
      ],
      // One confirmation per order is its _id; a transaction confirms at most one order.
      [COLLECTIONS.confirmations]: [
        { key: { transactionId: 1 }, name: "pagaqr_confirmations_transaction", unique: true },
        { key: { attemptId: 1 }, name: "pagaqr_confirmations_attempt" },
      ],
      // A transaction is at most one incident.
      [COLLECTIONS.incidents]: [
        {
          key: { transactionId: 1 },
          name: "pagaqr_incidents_one_per_transaction",
          unique: true,
          partialFilterExpression: { transactionId: { $type: "string" } },
        },
        { key: { attemptId: 1 }, name: "pagaqr_incidents_attempt" },
      ],
      [COLLECTIONS.fulfillments]: [
        { key: { transactionId: 1 }, name: "pagaqr_fulfillments_transaction", unique: true },
        { key: { createdAt: 1, _id: 1 }, name: "pagaqr_fulfillments_created" },
      ],
      [COLLECTIONS.timeline]: [
        { key: { orderId: 1, seq: 1 }, name: "pagaqr_order_timeline_insertion", unique: true },
      ],
      [COLLECTIONS.events]: [],
      [COLLECTIONS.resolutions]: [],
      [COLLECTIONS.counters]: [],
      [COLLECTIONS.locks]: [],
    },
  },
];

/**
 * Prepares the collections and their unique indexes with the account that owns the database, never
 * with the application's. Every step is idempotent, so two instances preparing at once, or one that
 * stopped halfway, end in the same schema. Refuses a deployment without transactions first.
 */
export async function migrate(db: Db): Promise<void> {
  await checkDeployment(db);
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  const create = async (name: string) => {
    if (existing.has(name)) return;
    await db.createCollection(name).catch((error: unknown) => {
      if ((error as { code?: unknown }).code !== NAMESPACE_EXISTS) throw error;
    });
  };
  await create(COLLECTIONS.migrations);
  const migrations = db.collection<{ _id: string; appliedAt: Date }>(COLLECTIONS.migrations);
  for (const { name, indexes } of MIGRATIONS) {
    if ((await migrations.findOne({ _id: name })) !== null) continue;
    for (const [collection, descriptions] of Object.entries(indexes)) {
      await create(collection);
      if (descriptions.length > 0) await db.collection(collection).createIndexes([...descriptions]);
    }
    await migrations.updateOne({ _id: name }, { $setOnInsert: { appliedAt: new Date() } }, { upsert: true });
  }
}
