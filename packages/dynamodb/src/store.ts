import { randomUUID } from "node:crypto";
import {
  type AttributeValue,
  type DynamoDBClient,
  GetItemCommand,
  QueryCommand,
  type TransactWriteItem,
  TransactWriteItemsCommand,
  UpdateItemCommand,
} from "@aws-sdk/client-dynamodb";
import { INDEX } from "./table.js";

export type Item = Record<string, AttributeValue>;
export type Write = TransactWriteItem;

export const S = (value: string): AttributeValue => ({ S: value });
export const N = (value: number): AttributeValue => ({ N: String(value) });
export const BOOL = (value: boolean): AttributeValue => ({ BOOL: value });

export const str = (item: Item, name: string): string | undefined => item[name]?.S;
export const num = (item: Item, name: string): number | undefined => {
  const value = item[name]?.N;
  return value === undefined ? undefined : Number(value);
};

/** A whole number as a fixed-width key, so the index sorts it as a number. */
export const pad = (value: number) => String(value).padStart(16, "0");

// DynamoDB allows 100 actions per transaction; the adapter's largest writes a dozen.
const MAX_ACTIONS = 100;
// A transaction that lost a race is built again from fresh reads, a bounded number of times.
const ROUNDS = 30;
// A transaction whose outcome is unknown is sent again with the same token, which DynamoDB applies
// at most once.
const RESENDS = 4;

export interface Table {
  readonly client: DynamoDBClient;
  readonly name: string;
  /** Prepended to every partition key, so several stores can share one table without meeting. */
  readonly prefix: string;
  readonly pageSize: number | undefined;
}

export interface Plan<T> {
  readonly writes: readonly Write[];
  readonly result: T;
}

const pause = (round: number) =>
  new Promise((resolve) => setTimeout(resolve, Math.min(5 * 2 ** round, 200) * (0.5 + Math.random())));

const name = (error: unknown) => (error instanceof Error ? error.name : "");

/** Another writer got there first: nothing of this transaction was applied. */
function lostRace(error: unknown): boolean {
  if (name(error) === "TransactionCanceledException") {
    const reasons = (error as { CancellationReasons?: { Code?: string }[] }).CancellationReasons ?? [];
    return reasons.every(({ Code }) =>
      [undefined, "None", "ConditionalCheckFailed", "TransactionConflict"].includes(Code),
    );
  }
  return ["ConditionalCheckFailedException", "TransactionConflictException"].includes(name(error));
}

/** The request may or may not have been applied. */
function uncertain(error: unknown): boolean {
  if (
    [
      "TransactionInProgressException",
      "InternalServerError",
      "ServiceUnavailable",
      "ThrottlingException",
      "ProvisionedThroughputExceededException",
      "RequestLimitExceeded",
      "TimeoutError",
    ].includes(name(error))
  )
    return true;
  // No HTTP answer at all: the connection broke somewhere between the request and the response.
  const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
  return error instanceof Error && status === undefined && !lostRace(error);
}

async function commit(table: Table, writes: readonly Write[]): Promise<void> {
  if (writes.length > MAX_ACTIONS) throw new Error("A pagaqr transaction exceeded DynamoDB's action limit");
  const token = randomUUID();
  for (let send = 1; ; send++) {
    try {
      await table.client.send(
        new TransactWriteItemsCommand({ TransactItems: [...writes], ClientRequestToken: token }),
      );
      return;
    } catch (error) {
      if (!uncertain(error) || send === RESENDS) throw error;
      await pause(send);
    }
  }
}

/**
 * Builds a plan from consistent reads and commits its writes in one transaction. Every write is
 * conditioned on what the reads saw, so a plan that lost a race is discarded and built again from
 * the durable state, never applied over it.
 */
export async function run<T>(table: Table, build: () => Promise<Plan<T>>): Promise<T> {
  for (let round = 1; ; round++) {
    const plan = await build();
    if (plan.writes.length === 0) return plan.result;
    try {
      await commit(table, plan.writes);
      return plan.result;
    } catch (error) {
      if (!lostRace(error) || round === ROUNDS) throw error;
      await pause(round);
    }
  }
}

export async function get(table: Table, pk: string, sk: string): Promise<Item | undefined> {
  const { Item: item } = await table.client.send(
    new GetItemCommand({ TableName: table.name, Key: { pk: S(pk), sk: S(sk) }, ConsistentRead: true }),
  );
  return item;
}

/** Every item of a partition whose sort key starts with `prefix`, in key order, read consistently. */
export async function partition(table: Table, pk: string, prefix: string): Promise<Item[]> {
  const items: Item[] = [];
  let start: Item | undefined;
  do {
    const page = await table.client.send(
      new QueryCommand({
        TableName: table.name,
        KeyConditionExpression: "pk = :pk AND begins_with(sk, :prefix)",
        ExpressionAttributeValues: { ":pk": S(pk), ":prefix": S(prefix) },
        ConsistentRead: true,
        ExclusiveStartKey: start,
        Limit: table.pageSize,
      }),
    );
    items.push(...(page.Items ?? []));
    start = page.LastEvaluatedKey;
  } while (start !== undefined);
  return items;
}

/**
 * The keys an index lists under `list`, page by page in sort order. The index lags behind the
 * table: whatever it lists is only a candidate, re-read from its own key before anything relies on it.
 */
export async function* indexed(table: Table, list: string): AsyncGenerator<{ pk: string; sk: string }[]> {
  let start: Item | undefined;
  do {
    const page = await table.client.send(
      new QueryCommand({
        TableName: table.name,
        IndexName: INDEX,
        KeyConditionExpression: "gsi1pk = :list",
        ExpressionAttributeValues: { ":list": S(table.prefix + list) },
        ExclusiveStartKey: start,
        Limit: table.pageSize,
      }),
    );
    yield (page.Items ?? []).flatMap((item) => {
      const pk = str(item, "pk");
      const sk = str(item, "sk");
      return pk === undefined || sk === undefined ? [] : [{ pk, sk }];
    });
    start = page.LastEvaluatedKey;
  } while (start !== undefined);
}

/** The next number of a counter. A number taken by a write that then lost its race is never reused. */
export async function next(table: Table, counter: string): Promise<number> {
  const { Attributes } = await table.client.send(
    new UpdateItemCommand({
      TableName: table.name,
      Key: { pk: S(table.prefix + counter), sk: S(counter) },
      UpdateExpression: "ADD n :one",
      ExpressionAttributeValues: { ":one": N(1) },
      ReturnValues: "UPDATED_NEW",
    }),
  );
  const value = Attributes === undefined ? undefined : num(Attributes, "n");
  if (value === undefined) throw new Error("The counter returned no value");
  return value;
}

export const put = (table: Table, item: Item, condition: string, values?: Item): Write => ({
  Put: {
    TableName: table.name,
    Item: item,
    ConditionExpression: condition,
    ...(values === undefined ? {} : { ExpressionAttributeValues: values }),
  },
});

export const check = (table: Table, pk: string, sk: string, condition: string): Write => ({
  ConditionCheck: { TableName: table.name, Key: { pk: S(pk), sk: S(sk) }, ConditionExpression: condition },
});

/** Writes `item` only if it is still the revision that was read: absent when `revision` is undefined. */
export const putRevision = (table: Table, item: Item, revision: number | undefined): Write =>
  revision === undefined
    ? put(table, { ...item, rev: N(1) }, "attribute_not_exists(pk)")
    : put(table, { ...item, rev: N(revision + 1) }, "rev = :rev", { ":rev": N(revision) });
