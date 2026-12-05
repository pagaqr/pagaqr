import { createHash } from "node:crypto";
import type { ClientSession, Db, Document } from "mongodb";

export const COLLECTIONS = {
  attempts: "pagaqr_attempts",
  events: "pagaqr_events",
  confirmations: "pagaqr_confirmations",
  incidents: "pagaqr_incidents",
  resolutions: "pagaqr_incident_resolutions",
  fulfillments: "pagaqr_fulfillments",
  timeline: "pagaqr_order_timeline",
  counters: "pagaqr_counters",
  locks: "pagaqr_locks",
  migrations: "pagaqr_migrations",
} as const;

const DUPLICATE_KEY = 11000;
// A standalone server refuses a session's transaction number with IllegalOperation.
const ILLEGAL_OPERATION = 20;
const code = (error: unknown) =>
  typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined;
export const isDuplicateKey = (error: unknown) => code(error) === DUPLICATE_KEY;

export const NO_REPLICA_SET =
  "pagaqr needs a MongoDB replica set: a standalone server has no multi-document transactions";
export const NO_PRIMARY =
  "pagaqr needs a writable primary in the MongoDB replica set: none answered, so no transaction can commit";

/**
 * Refuses a deployment where a payment could not be written atomically: the server must be a
 * member of a replica set (or a mongos) and the connection must reach its writable primary.
 */
export function requireTransactionalDeployment(hello: Document): void {
  if (hello["msg"] === "isdbgrid") return;
  if (typeof hello["setName"] !== "string" || hello["setName"] === "") throw new Error(NO_REPLICA_SET);
  if (hello["isWritablePrimary"] !== true) throw new Error(NO_PRIMARY);
}

/** Asks the server what it is, and turns an unreachable primary into the same clear refusal. */
export async function checkDeployment(db: Db): Promise<void> {
  let hello: Document;
  try {
    hello = await db.command({ hello: 1 });
  } catch (cause) {
    throw new Error(NO_PRIMARY, { cause });
  }
  requireTransactionalDeployment(hello);
}

// A duplicate key aborts the whole transaction in MongoDB: there is no statement-level undo. Every
// write is checked first under the locks below, so a duplicate only means a concurrent transaction
// committed the same key after this one's snapshot. Running it again from the start then sees it.
const ATTEMPTS = 5;

/**
 * Runs one unit of work in a transaction of its own session, with snapshot reads and majority
 * writes. The driver retries a write conflict from the start; nothing of an aborted attempt stays.
 */
export async function inTransaction<T>(db: Db, work: (session: ClientSession) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const session = db.client.startSession();
    try {
      return await session.withTransaction(() => work(session), {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
        readPreference: "primary",
      });
    } catch (error) {
      if (isDuplicateKey(error) && attempt < ATTEMPTS) continue;
      if (code(error) === ILLEGAL_OPERATION) throw new Error(NO_REPLICA_SET, { cause: error });
      if (error instanceof Error && error.name === "MongoServerSelectionError")
        throw new Error(NO_PRIMARY, { cause: error });
      throw error;
    } finally {
      await session.endSession();
    }
  }
}

/**
 * Writes the lock document of `key` in `space` inside the transaction. Two transactions that write
 * the same document conflict, and the one that loses starts over after the winner commits: the
 * document is the turn they take, held until commit even if it did not exist before.
 */
export async function lock(db: Db, session: ClientSession, space: string, key: string): Promise<void> {
  const id = `${space}:${createHash("sha256").update(key).digest("hex")}`;
  await db
    .collection<{ _id: string; n: number }>(COLLECTIONS.locks)
    .updateOne({ _id: id }, { $inc: { n: 1 } }, { upsert: true, session });
}

/** The next value of a counter, inside the transaction: it also serializes its writers. */
export async function next(db: Db, session: ClientSession, name: string): Promise<number> {
  const counter = await db
    .collection<{ _id: string; value: number }>(COLLECTIONS.counters)
    .findOneAndUpdate(
      { _id: name },
      { $inc: { value: 1 } },
      { upsert: true, returnDocument: "after", session },
    );
  if (counter === null) throw new Error("The counter was not written");
  return counter.value;
}
