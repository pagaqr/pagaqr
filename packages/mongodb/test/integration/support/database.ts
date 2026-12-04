import { randomBytes } from "node:crypto";
import { type Db, MongoClient } from "mongodb";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
// The only options a test URL may carry: who authenticates it and how it reaches the replica set.
const OPTIONS = new Set(["authSource", "directConnection", "replicaSet"]);
const MISSING =
  "PAGAQR_TEST_MONGODB_URL must be the mongodb:// URL of a local test replica set: run " +
  "`docker compose --profile mongodb up -d --wait mongo` and use the port of " +
  "`docker compose --profile mongodb port mongo 27017` with ?authSource=admin&directConnection=true&replicaSet=rs0";

/**
 * Refuses anything that is not a local test deployment before a single connection is made,
 * so a misconfigured URL can never point the battery at real data.
 */
export function assertTestTarget(url: string | undefined): URL {
  let parsed: URL;
  try {
    parsed = new URL(url ?? "");
  } catch {
    throw new Error(MISSING);
  }
  if (parsed.protocol !== "mongodb:") throw new Error(MISSING);
  for (const key of parsed.searchParams.keys())
    if (!OPTIONS.has(key)) throw new Error(`PAGAQR_TEST_MONGODB_URL must not carry ${key}`);
  if (!LOCAL_HOSTS.has(parsed.hostname))
    throw new Error("The MongoDB battery only runs against a local server");
  if (!parsed.pathname.slice(1).startsWith("pagaqr_test"))
    throw new Error("The MongoDB battery only runs against a test database named pagaqr_test*");
  return parsed;
}

export interface IsolatedDatabase {
  readonly name: string;
  /** The client of the deployment's administrator, who owns the collections in the battery. */
  readonly client: MongoClient;
  readonly db: Db;
  /** A client for a user of this database, authenticated against it. */
  connect(user: string, password: string): MongoClient;
  dispose(): Promise<void>;
}

const server = () => assertTestTarget(process.env["PAGAQR_TEST_MONGODB_URL"]);

/** A client for the deployment, with the options of the test URL. */
export function clientFor(url: URL, options: { serverSelectionTimeoutMS?: number } = {}): MongoClient {
  return new MongoClient(url.href, { serverSelectionTimeoutMS: 10_000, maxPoolSize: 8, ...options });
}

/**
 * A fresh database for the caller, dropped on dispose. Each caller gets its own, so no test
 * sees another's documents. A missing server fails loudly: the battery never skips.
 */
export async function isolatedDatabase(): Promise<IsolatedDatabase> {
  const url = server();
  const name = `pagaqr_test_${String(process.pid)}_${randomBytes(4).toString("hex")}`;
  const client = clientFor(url);
  try {
    await client.connect();
  } catch (cause) {
    await client.close();
    throw new Error(MISSING, { cause });
  }
  const db = client.db(name);
  return {
    name,
    client,
    db,
    connect(user, password) {
      const app = new URL(url.href);
      app.username = user;
      app.password = password;
      app.pathname = `/${name}`;
      app.searchParams.set("authSource", name);
      return clientFor(app);
    },
    async dispose() {
      try {
        // Users and roles live in the deployment, not in the database: they go first.
        await db.command({ dropAllUsersFromDatabase: 1 });
        await db.command({ dropAllRolesFromDatabase: 1 });
        await db.dropDatabase();
      } finally {
        await client.close();
      }
    },
  };
}

/** Creates a user of the database with a random synthetic password and no role; the caller drops it. */
export async function createAccount(db: Db): Promise<{ user: string; password: string }> {
  const user = `pagaqr_app_${randomBytes(6).toString("hex")}`;
  const password = randomBytes(18).toString("base64url");
  await db.command({ createUser: user, pwd: password, roles: [] });
  return { user, password };
}

export async function dropAccount(db: Db, user: string): Promise<void> {
  await db.command({ dropUser: user }).catch(() => undefined);
}
