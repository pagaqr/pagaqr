import { randomBytes } from "node:crypto";
import pg from "pg";

/** Where the persistence batteries find their Postgres; see test/compose.postgres.yaml. */
const DEFAULT_URL = "postgres://pagaqr:pagaqr-test@127.0.0.1:55432/pagaqr_test";
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/**
 * Refuses anything that is not a local test database before a single connection is made,
 * so a misconfigured URL can never point the batteries at real data.
 */
export function assertTestTarget(url: string | undefined): URL {
  let parsed: URL;
  try {
    parsed = new URL(url ?? "");
  } catch {
    throw new Error("PAGAQR_TEST_DATABASE_URL must be a postgres:// URL of a local test database");
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("PAGAQR_TEST_DATABASE_URL must be a postgres:// URL of a local test database");
  }
  // The driver lets a parameter override the host, the port and more: a test URL carries none.
  if (parsed.search !== "") {
    throw new Error("PAGAQR_TEST_DATABASE_URL must not carry parameters: they can redirect the connection");
  }
  if (!LOCAL_HOSTS.has(parsed.hostname)) {
    throw new Error("The persistence batteries only run against a local Postgres");
  }
  if (!parsed.pathname.slice(1).startsWith("pagaqr_test")) {
    throw new Error("The persistence batteries only run against a test database named pagaqr_test*");
  }
  return parsed;
}

export interface IsolatedDatabase {
  readonly name: string;
  readonly url: string;
  readonly pool: pg.Pool;
  copyForRecovery(authorize: () => boolean | Promise<boolean>): Promise<IsolatedDatabase | undefined>;
  dispose(): Promise<void>;
}

/** The admin URL of the test server, from the environment or the local compose default. */
export function testServerUrl(): URL {
  return assertTestTarget(process.env["PAGAQR_TEST_DATABASE_URL"] ?? DEFAULT_URL);
}

/**
 * A fresh database for the caller, dropped on dispose. Each caller gets its own, so no test
 * sees another's rows. A missing server fails loudly: the battery never skips.
 */
export async function isolatedDatabase(): Promise<IsolatedDatabase> {
  return createFixtureDatabase(testServerUrl());
}

async function createFixtureDatabase(server: URL, source?: string): Promise<IsolatedDatabase> {
  const name = `pagaqr_test_${process.pid}_${randomBytes(4).toString("hex")}`;
  const admin = new pg.Client({ connectionString: server.href });
  try {
    await admin.connect();
  } catch (cause) {
    throw new Error(
      "Test Postgres is not reachable: run `docker compose -f test/compose.postgres.yaml up -d --wait`",
      { cause },
    );
  }
  try {
    const template = source === undefined ? "" : " TEMPLATE " + source;
    await admin.query("CREATE DATABASE " + name + template);
  } finally {
    await admin.end();
  }
  const url = new URL(server.href);
  url.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: url.href, max: 4 });
  let closed: Promise<void> | undefined;
  const disconnect = () => (closed ??= pool.end());
  return {
    name,
    url: url.href,
    pool,
    async copyForRecovery(authorize) {
      if (!(await authorize())) return undefined;
      await disconnect();
      // Only fixture databases allocated on the already validated server can be templates.
      return createFixtureDatabase(server, name);
    },
    async dispose() {
      await disconnect();
      const cleanup = new pg.Client({ connectionString: server.href });
      await cleanup.connect();
      try {
        await cleanup.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      } finally {
        await cleanup.end();
      }
    },
  };
}
