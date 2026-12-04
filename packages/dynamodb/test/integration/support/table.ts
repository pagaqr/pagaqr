import { randomBytes } from "node:crypto";
import { DeleteTableCommand, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { createTable } from "../../../src/index.js";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const MISSING =
  "PAGAQR_TEST_DYNAMODB_ENDPOINT must be the http:// endpoint of a local DynamoDB Local: run " +
  "`docker compose --profile dynamodb up -d --wait dynamodb-ready` and use the port of " +
  "`docker compose --profile dynamodb port dynamodb 8000`";

// A synthetic account and region: DynamoDB Local accepts any, and nothing real is ever signed.
const SYNTHETIC = {
  region: "us-east-1",
  credentials: { accessKeyId: "pagaqrtest", secretAccessKey: "pagaqrtest-local" },
} as const;

/**
 * Refuses anything that is not DynamoDB Local on this machine before a single request is signed,
 * so a misconfigured endpoint can never point the battery at a real account.
 */
export function assertTestEndpoint(endpoint: string | undefined): URL {
  let parsed: URL;
  try {
    parsed = new URL(endpoint ?? "");
  } catch {
    throw new Error(MISSING);
  }
  if (parsed.protocol !== "http:" || parsed.pathname !== "/" || parsed.search !== "")
    throw new Error(MISSING);
  if (!LOCAL_HOSTS.has(parsed.hostname))
    throw new Error("The DynamoDB battery only runs against a local server");
  return parsed;
}

/** A client of the local server, with the synthetic account. Each call is a separate client. */
export function localClient(): DynamoDBClient {
  const endpoint = assertTestEndpoint(process.env["PAGAQR_TEST_DYNAMODB_ENDPOINT"]);
  return new DynamoDBClient({ ...SYNTHETIC, endpoint: endpoint.origin });
}

export interface IsolatedTable {
  readonly name: string;
  readonly client: DynamoDBClient;
  dispose(): Promise<void>;
}

/**
 * A fresh table for the caller, deleted on dispose. Each caller gets its own, so no test sees
 * another's items. A missing server fails loudly: the battery never skips.
 */
export async function isolatedTable(): Promise<IsolatedTable> {
  const client = localClient();
  const name = `pagaqr_test_${String(process.pid)}_${randomBytes(4).toString("hex")}`;
  // A server that is still starting refuses the connection for a few seconds.
  for (let retry = 0; ; retry++) {
    try {
      await createTable(client, name);
      break;
    } catch (cause) {
      const answered = (cause as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (answered === undefined && retry < 30) {
        await new Promise((resolve) => setTimeout(resolve, 1_000));
        continue;
      }
      client.destroy();
      throw new Error(MISSING, { cause });
    }
  }
  return {
    name,
    client,
    async dispose() {
      try {
        await client.send(new DeleteTableCommand({ TableName: name }));
      } finally {
        client.destroy();
      }
    },
  };
}

/** A key prefix of its own, for a fixture that shares a table with others. */
export const isolatedPrefix = () => `pagaqr-test-${randomBytes(6).toString("hex")}/`;
