import {
  CreateTableCommand,
  DescribeTableCommand,
  type DynamoDBClient,
  ResourceInUseException,
  UpdateTimeToLiveCommand,
} from "@aws-sdk/client-dynamodb";

/** The secondary index of every listing. It projects only keys: the item itself is always re-read. */
export const INDEX = "gsi1";
/** The attribute DynamoDB's TTL may use to delete an item nobody needs any more. Never read. */
export const TTL_ATTRIBUTE = "expiresAtEpoch";

const TABLE_NAME = /^[A-Za-z0-9_.-]{3,255}$/;

export function assertTableName(name: string): void {
  if (!TABLE_NAME.test(name))
    throw new Error("The DynamoDB table name must be 3 to 255 letters, digits, _ . or -");
}

/**
 * Creates the pagaqr table, with its listing index and on-demand capacity, and waits until it is
 * active. Run it with the account that owns the table, in a step of its own before the application
 * starts. A table that already exists is left as it is, so running it again is safe.
 */
export async function createTable(client: DynamoDBClient, tableName: string): Promise<void> {
  assertTableName(tableName);
  try {
    await client.send(
      new CreateTableCommand({
        TableName: tableName,
        BillingMode: "PAY_PER_REQUEST",
        AttributeDefinitions: [
          { AttributeName: "pk", AttributeType: "S" },
          { AttributeName: "sk", AttributeType: "S" },
          { AttributeName: "gsi1pk", AttributeType: "S" },
          { AttributeName: "gsi1sk", AttributeType: "S" },
        ],
        KeySchema: [
          { AttributeName: "pk", KeyType: "HASH" },
          { AttributeName: "sk", KeyType: "RANGE" },
        ],
        GlobalSecondaryIndexes: [
          {
            IndexName: INDEX,
            KeySchema: [
              { AttributeName: "gsi1pk", KeyType: "HASH" },
              { AttributeName: "gsi1sk", KeyType: "RANGE" },
            ],
            Projection: { ProjectionType: "KEYS_ONLY" },
          },
        ],
      }),
    );
  } catch (error) {
    if (!(error instanceof ResourceInUseException)) throw error;
  }
  for (let wait = 0; ; wait++) {
    const { Table } = await client.send(new DescribeTableCommand({ TableName: tableName }));
    const indexes = Table?.GlobalSecondaryIndexes ?? [];
    if (Table?.TableStatus === "ACTIVE" && indexes.every((index) => index.IndexStatus === "ACTIVE")) break;
    if (wait === 120) throw new Error("The pagaqr table did not become active");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  // TTL only cleans up: every expiry the adapter decides on is read against the port's clock.
  try {
    await client.send(
      new UpdateTimeToLiveCommand({
        TableName: tableName,
        TimeToLiveSpecification: { AttributeName: TTL_ATTRIBUTE, Enabled: true },
      }),
    );
  } catch (error) {
    // Already enabled on this attribute.
    if (!(error instanceof Error && /already enabled/i.test(error.message))) throw error;
  }
}
