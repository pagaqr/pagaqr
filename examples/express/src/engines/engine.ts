// The store picks its engine from its configuration: MySQL or MongoDB by the scheme of DATABASE_URL, DynamoDB by
// DYNAMODB_TABLE. Each engine gives the SDK its persistence and the store its orders.
import type { PersistencePort } from "pagaqr";
import type { Orders } from "../orders.ts";

export interface Engine {
  readonly persistence: PersistencePort;
  readonly orders: Orders;
  /** Fails when the database does not answer. */
  ping(): Promise<void>;
}

export type EngineName = "mysql" | "mongodb" | "dynamodb";

/** Which engine the environment configures, or undefined when it configures none or more than one. */
export function engineOf(env: NodeJS.ProcessEnv): EngineName | undefined {
  const url = env["DATABASE_URL"];
  const table = env["DYNAMODB_TABLE"];
  if (url && table) return undefined;
  if (table) return "dynamodb";
  if (url?.startsWith("mysql://")) return "mysql";
  if (url?.startsWith("mongodb://") || url?.startsWith("mongodb+srv://")) return "mongodb";
  return undefined;
}

export async function openEngine(env: NodeJS.ProcessEnv): Promise<Engine> {
  switch (engineOf(env)) {
    case "mysql":
      return (await import("./mysql.ts")).openMysql(env["DATABASE_URL"]!);
    case "mongodb":
      return (await import("./mongodb.ts")).openMongo(env["DATABASE_URL"]!);
    case "dynamodb":
      return (await import("./dynamodb.ts")).openDynamo(env["DYNAMODB_TABLE"]!);
    default:
      throw new Error("Set DATABASE_URL (mysql:// or mongodb://) or DYNAMODB_TABLE, not both");
  }
}
