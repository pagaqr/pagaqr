import { randomBytes } from "node:crypto";
import mysql from "mysql2/promise";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const MISSING =
  "PAGAQR_TEST_MYSQL_URL must be the mysql:// URL of a local test database: run " +
  "`docker compose --profile mysql up -d --wait mysql` and use the port of `docker compose --profile mysql port mysql 3306`";

/**
 * Refuses anything that is not a local test database before a single connection is made,
 * so a misconfigured URL can never point the battery at real data.
 */
export function assertTestTarget(url: string | undefined): URL {
  let parsed: URL;
  try {
    parsed = new URL(url ?? "");
  } catch {
    throw new Error(MISSING);
  }
  if (parsed.protocol !== "mysql:") throw new Error(MISSING);
  // The driver reads options from the query string: a test URL carries none.
  if (parsed.search !== "") throw new Error("PAGAQR_TEST_MYSQL_URL must not carry parameters");
  if (!LOCAL_HOSTS.has(parsed.hostname))
    throw new Error("The MySQL battery only runs against a local server");
  if (!parsed.pathname.slice(1).startsWith("pagaqr_test"))
    throw new Error("The MySQL battery only runs against a test database named pagaqr_test*");
  return parsed;
}

// The synthetic accounts authenticate with caching_sha2_password over plain TCP. Fetching the
// server's key is only acceptable because assertTestTarget pins the battery to loopback.
const LOOPBACK_ONLY = { allowPublicKeyRetrieval: true } as const;

export interface IsolatedDatabase {
  readonly name: string;
  /** The URL of the database for the server's administrator, who owns its tables in the battery. */
  readonly url: string;
  readonly pool: mysql.Pool;
  /** A pool for any account, on this database. */
  connect(user: string, password: string): mysql.Pool;
  dispose(): Promise<void>;
}

/**
 * The administrator of the test server. The Compose service gives `root` the same synthetic
 * password as its user, and only the administrator may create a database per test.
 */
function adminUrl(): URL {
  const server = assertTestTarget(process.env["PAGAQR_TEST_MYSQL_URL"]);
  const admin = new URL(server.href);
  admin.username = "root";
  admin.pathname = "/";
  return admin;
}

/**
 * A fresh database for the caller, dropped on dispose. Each caller gets its own, so no test
 * sees another's rows. A missing server fails loudly: the battery never skips.
 */
export async function isolatedDatabase(): Promise<IsolatedDatabase> {
  const server = adminUrl();
  const name = `pagaqr_test_${String(process.pid)}_${randomBytes(4).toString("hex")}`;
  let admin: mysql.Connection;
  try {
    admin = await mysql.createConnection({ uri: server.href, ...LOOPBACK_ONLY });
  } catch (cause) {
    throw new Error(MISSING, { cause });
  }
  try {
    await admin.query(`CREATE DATABASE ${name}`);
  } finally {
    await admin.end();
  }
  const url = new URL(server.href);
  url.pathname = `/${name}`;
  const connect = (user: string, password: string) =>
    mysql.createPool({
      host: url.hostname,
      port: Number(url.port),
      user,
      password,
      database: name,
      connectionLimit: 4,
      ...LOOPBACK_ONLY,
    });
  const pool = connect(decodeURIComponent(url.username), decodeURIComponent(url.password));
  return {
    name,
    url: url.href,
    pool,
    connect,
    async dispose() {
      await pool.end();
      const cleanup = await mysql.createConnection({ uri: server.href, ...LOOPBACK_ONLY });
      try {
        await cleanup.query(`DROP DATABASE IF EXISTS ${name}`);
      } finally {
        await cleanup.end();
      }
    },
  };
}

/** Creates an account with a random synthetic password; the caller drops it. */
export async function createAccount(pool: mysql.Pool): Promise<{ user: string; password: string }> {
  const user = `pagaqr_app_${randomBytes(6).toString("hex")}`;
  const password = randomBytes(18).toString("base64url");
  await pool.query("CREATE USER ?@'%' IDENTIFIED BY ?", [user, password]);
  return { user, password };
}

export async function dropAccount(pool: mysql.Pool, user: string): Promise<void> {
  await pool.query("DROP USER IF EXISTS ?@'%'", [user]);
}
