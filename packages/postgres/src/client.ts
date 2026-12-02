import type { Pool, PoolClient } from "pg";

export interface Checkout {
  readonly client: PoolClient;
  /** Returns the client to the pool, or closes it when it may be broken or still holding a lock. */
  readonly done: (broken?: boolean) => void;
}

/**
 * Takes a client from the pool for one unit of work. A connection lost while checked out is
 * reported on the client as well as on the failed query: the query's rejection carries it, and
 * without this listener the event would crash the process.
 */
export async function checkout(pool: Pool): Promise<Checkout> {
  const client = await pool.connect();
  const ignore = () => undefined;
  client.on("error", ignore);
  return {
    client,
    done: (broken = false) => {
      client.off("error", ignore);
      client.release(broken);
    },
  };
}
