// DynamoDB: the SDK's table and the store's order table. The client takes its region, credentials and endpoint from the
// standard AWS variables (AWS_REGION, AWS_ENDPOINT_URL_DYNAMODB, ...).
import {
  ConditionalCheckFailedException,
  CreateTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
  ResourceInUseException,
} from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { createDynamoPersistence, createTable } from "@pagaqr/dynamodb";
import type { OrderId } from "pagaqr";
import { hashSession, newOrderKeys, snapshotOf, type Orders } from "../orders.ts";
import type { Engine } from "./engine.ts";

/** The store's orders live in a table of their own, next to the SDK's. */
const ordersTable = (table: string) => `${table}-pedidos`;

export function openDynamo(table: string): Engine {
  const client = new DynamoDBClient({});
  const documents = DynamoDBDocumentClient.from(client);
  const TableName = ordersTable(table);
  const orders: Orders = {
    async create(total) {
      const { id, session } = newOrderKeys();
      await documents.send(
        new PutCommand({
          TableName,
          Item: {
            id,
            sessionHash: hashSession(session),
            totalCentavos: total,
            createdAt: new Date().toISOString(),
          },
          ConditionExpression: "attribute_not_exists(id)",
        }),
      );
      return { id, session };
    },
    async ownedBy(id, session) {
      if (!session) return false;
      const { Item } = await documents.send(new GetCommand({ TableName, Key: { id }, ConsistentRead: true }));
      return Item?.["sessionHash"] === hashSession(session);
    },
    async snapshot(id: OrderId) {
      const { Item } = await documents.send(new GetCommand({ TableName, Key: { id }, ConsistentRead: true }));
      return Item ? snapshotOf(id, Item["totalCentavos"]) : undefined;
    },
    async markFulfilled(id) {
      try {
        await documents.send(
          new UpdateCommand({
            TableName,
            Key: { id },
            UpdateExpression: "SET fulfilledAt = :now",
            ConditionExpression: "attribute_exists(id) AND attribute_not_exists(fulfilledAt)",
            ExpressionAttributeValues: { ":now": new Date().toISOString() },
          }),
        );
        return true;
      } catch (cause) {
        if (cause instanceof ConditionalCheckFailedException) return false;
        throw cause;
      }
    },
  };
  return {
    persistence: createDynamoPersistence({ client, tableName: table }),
    orders,
    ping: async () => void (await client.send(new DescribeTableCommand({ TableName: table }))),
  };
}

/** Creates the SDK's table and the store's order table; both steps are idempotent. */
export async function prepareDynamo(table: string) {
  const client = new DynamoDBClient({});
  try {
    await createTable(client, table);
    try {
      await client.send(
        new CreateTableCommand({
          TableName: ordersTable(table),
          BillingMode: "PAY_PER_REQUEST",
          AttributeDefinitions: [{ AttributeName: "id", AttributeType: "S" }],
          KeySchema: [{ AttributeName: "id", KeyType: "HASH" }],
        }),
      );
    } catch (cause) {
      if (!(cause instanceof ResourceInUseException)) throw cause;
    }
  } finally {
    client.destroy();
  }
}
