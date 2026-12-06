// Prepares the database as a step of its own before the store starts: the SDK's schema, the store's orders and the
// application account's permissions. The store itself never prepares anything.
// MySQL and MongoDB: PAGAQR_MIGRATOR_DATABASE_URL (owner), PAGAQR_APPLICATION_ACCOUNT and, to create that account when
// it does not exist yet, PAGAQR_APP_PASSWORD. DynamoDB: DYNAMODB_TABLE, with the AWS credentials of the deployment.

async function main(env: NodeJS.ProcessEnv): Promise<void> {
  const owner = env["PAGAQR_MIGRATOR_DATABASE_URL"];
  const account = env["PAGAQR_APPLICATION_ACCOUNT"];
  const password = env["PAGAQR_APP_PASSWORD"];
  const table = env["DYNAMODB_TABLE"];
  if (table && !owner) {
    await (await import("./engines/dynamodb.ts")).prepareDynamo(table);
  } else if (owner?.startsWith("mysql://") && account) {
    await (await import("./engines/mysql.ts")).prepareMysql(owner, account, password);
  } else if ((owner?.startsWith("mongodb://") || owner?.startsWith("mongodb+srv://")) && account) {
    await (await import("./engines/mongodb.ts")).prepareMongo(owner, account, password);
  } else {
    throw new Error("Set PAGAQR_MIGRATOR_DATABASE_URL and PAGAQR_APPLICATION_ACCOUNT, or DYNAMODB_TABLE");
  }
  process.stdout.write("Store and payment schema prepared for the application account\n");
}

void main(process.env).catch((cause: unknown) => {
  process.stderr.write(`The preparation failed: ${cause instanceof Error ? cause.message : "unknown"}\n`);
  process.exitCode = 1;
});
