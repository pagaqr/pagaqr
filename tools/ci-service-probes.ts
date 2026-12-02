import { setTimeout } from "node:timers/promises";
import {
  CreateTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
  GetItemCommand,
  ListTablesCommand,
  PutItemCommand,
} from "@aws-sdk/client-dynamodb";
import { MongoClient } from "mongodb";
import { createConnection } from "mysql2/promise";
import type { RowDataPacket } from "mysql2";
import pg from "pg";

export const FIXTURE_USER = "pagaqr";
export const FIXTURE_PASSWORD = "pagaqr-test";
export const FIXTURE_DATABASE = "pagaqr_test";

export function requireMongoPrimary(hello: { setName?: unknown; isWritablePrimary?: unknown }): void {
  if (hello.setName !== "rs0" || hello.isWritablePrimary !== true)
    throw new Error("MongoDB requires an elected writable primary in rs0");
}

export function requireActiveTable(status: string | undefined): void {
  if (status !== "ACTIVE") throw new Error("DynamoDB Local table is not ACTIVE");
}

function sqlConnection(port: number) {
  return {
    host: "127.0.0.1",
    port,
    user: FIXTURE_USER,
    password: FIXTURE_PASSWORD,
    database: FIXTURE_DATABASE,
  };
}

export async function probePostgres(port: number): Promise<string> {
  const client = new pg.Client({ ...sqlConnection(port), connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
    const result = await client.query<{ version: string; identity: string; value: number }>(
      "SELECT current_setting('server_version') AS version, current_user AS identity, 1 AS value",
    );
    const row = result.rows[0];
    if (row?.identity !== FIXTURE_USER || row.value !== 1)
      throw new Error("Postgres identity or SELECT failed");
    return row.version;
  } finally {
    await client.end();
  }
}

export async function probeMysql(port: number): Promise<string> {
  const connection = await createConnection({ ...sqlConnection(port), connectTimeout: 5000 });
  try {
    await connection.query("CREATE TEMPORARY TABLE service_probe (value INT NOT NULL) ENGINE=InnoDB");
    await connection.query("INSERT INTO service_probe (value) VALUES (1)");
    const [rows] = await connection.query<
      (RowDataPacket & { version: string; identity: string; value: number })[]
    >("SELECT VERSION() AS version, CURRENT_USER() AS identity, value FROM service_probe");
    const [ddl] = await connection.query<(RowDataPacket & { "Create Table": string })[]>(
      "SHOW CREATE TABLE service_probe",
    );
    const row = rows[0];
    if (
      row?.identity.split("@")[0] !== FIXTURE_USER ||
      row.value !== 1 ||
      !ddl[0]?.["Create Table"].includes("ENGINE=InnoDB")
    ) {
      throw new Error("MySQL identity or InnoDB round trip failed");
    }
    return row.version;
  } finally {
    await connection.end();
  }
}

export async function probeMongo(port: number): Promise<string> {
  const url = `mongodb://${FIXTURE_USER}:${FIXTURE_PASSWORD}@127.0.0.1:${String(port)}/admin?directConnection=true&replicaSet=rs0`;
  const client = new MongoClient(url, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const admin = client.db("admin");
    const identity = (await admin.command({ connectionStatus: 1 })) as {
      authInfo?: { authenticatedUsers?: { user: string; db: string }[] };
    };
    if (
      !identity.authInfo?.authenticatedUsers?.some(({ user, db }) => user === FIXTURE_USER && db === "admin")
    ) {
      throw new Error("MongoDB authenticated identity failed");
    }
    await admin.command({ ping: 1 });
    requireMongoPrimary(await admin.command({ hello: 1 }));
    const collection = client.db(FIXTURE_DATABASE).collection<{ probe: number }>("service_probe");
    const inserted = await collection.insertOne({ probe: 1 });
    if ((await collection.findOne({ _id: inserted.insertedId }))?.probe !== 1)
      throw new Error("MongoDB round trip failed");
    const info = (await admin.command({ buildInfo: 1 })) as { version?: unknown };
    if (typeof info.version !== "string") throw new Error("MongoDB version missing");
    return info.version;
  } finally {
    await client.close();
  }
}

export async function probeDynamo(port: number): Promise<string> {
  const client = new DynamoDBClient({
    endpoint: `http://127.0.0.1:${String(port)}`,
    region: "us-east-1",
    credentials: { accessKeyId: "pagaqrtest", secretAccessKey: "pagaqrtest-local" },
    maxAttempts: 1,
  });
  const sendOptions = { abortSignal: AbortSignal.timeout(45_000) };
  try {
    for (let retries = 0; ; retries++) {
      try {
        const tableList = await client.send(new ListTablesCommand({}), sendOptions);
        if (!Array.isArray(tableList.TableNames)) throw new Error("Invalid signed ListTables response");
        break;
      } catch (cause) {
        if (retries === 24) throw cause;
        await setTimeout(1000);
      }
    }
    const table = { TableName: "pagaqr_service_probe" };
    await client.send(
      new CreateTableCommand({
        ...table,
        BillingMode: "PAY_PER_REQUEST",
        AttributeDefinitions: [{ AttributeName: "key", AttributeType: "S" }],
        KeySchema: [{ AttributeName: "key", KeyType: "HASH" }],
      }),
      sendOptions,
    );
    let status: string | undefined;
    for (let tries = 0; tries < 10; tries++) {
      status = (await client.send(new DescribeTableCommand(table), sendOptions)).Table?.TableStatus;
      if (status === "ACTIVE") break;
      await setTimeout(500);
    }
    requireActiveTable(status);
    const key = { key: { S: "fixture" } };
    await client.send(new PutItemCommand({ ...table, Item: key }), sendOptions);
    const item = await client.send(
      new GetItemCommand({ ...table, Key: key, ConsistentRead: true }),
      sendOptions,
    );
    if (item.Item?.["key"]?.S !== "fixture") throw new Error("DynamoDB Local signed round trip failed");
    return "ACTIVE";
  } finally {
    client.destroy();
  }
}
