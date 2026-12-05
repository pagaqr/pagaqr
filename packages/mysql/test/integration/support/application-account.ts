import type mysql from "mysql2/promise";
import { createMysqlPersistence, grantApplicationAccount, migrate } from "../../../src/index.js";
import { createAccount, dropAccount, isolatedDatabase } from "./database.js";

type Grant = (pool: mysql.Pool, user: string) => Promise<void>;

/**
 * A database prepared by its owner and a pool for the application account the store deploys.
 * Whatever step fails, everything created before it is undone before the error reaches the caller.
 */
export async function applicationAccountPersistence(grant: Grant = grantApplicationAccount) {
  const db = await isolatedDatabase();
  const cleanup: (() => Promise<unknown>)[] = [() => db.dispose()];
  const dispose = async () => {
    for (const step of cleanup.splice(0).reverse()) await step();
  };
  try {
    await migrate(db.pool);
    const { user, password } = await createAccount(db.pool);
    cleanup.push(() => dropAccount(db.pool, user));
    await grant(db.pool, user);
    const appPool = db.connect(user, password);
    cleanup.push(() => appPool.end());
    const [rows] = await appPool.query("SELECT CURRENT_USER() AS who");
    const who = (rows as { who: string }[])[0]?.who;
    if (who !== `${user}@%`) throw new Error("The pool is not connected as the application account");
    return { persistence: createMysqlPersistence(appPool), dispose };
  } catch (cause) {
    await dispose();
    throw cause;
  }
}
