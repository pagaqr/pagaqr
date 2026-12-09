import { createServer, connect, type Socket } from "node:net";
import pg from "pg";
import { expect, test } from "vitest";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { STORE_POOL_LIMITS } from "../../src/store/database-limits";

/** A TCP relay to the test database that can stop answering without closing, like a stalled network path. */
async function freezableRelay(target: URL) {
  const sockets: Socket[] = [];
  let frozen = false;
  const server = createServer((client) => {
    const upstream = connect(Number(target.port), target.hostname);
    sockets.push(client, upstream);
    upstream.on("data", (chunk: Buffer) => {
      if (!frozen) client.write(chunk);
    });
    client.on("data", (chunk: Buffer) => {
      if (!frozen) upstream.write(chunk);
    });
    client.on("error", () => upstream.destroy());
    upstream.on("error", () => client.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The relay has no port");
  return {
    port: address.port,
    freeze: () => {
      frozen = true;
    },
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

// Breaks with: dropping query_timeout from the store's pool limits; the query then waits as long as the stall lasts.
test("a query on a connection that stops answering fails within the pool's limit", async () => {
  const db = await isolatedDatabase();
  const target = new URL(db.url);
  const relay = await freezableRelay(target);
  const url = new URL(db.url);
  url.hostname = "127.0.0.1";
  url.port = String(relay.port);
  const pool = new pg.Pool({ connectionString: url.href, max: 1, ...STORE_POOL_LIMITS });
  pool.on("error", () => undefined);
  try {
    expect((await pool.query<{ one: number }>("SELECT 1 AS one")).rows[0]?.one).toBe(1);
    relay.freeze();
    const started = Date.now();
    await expect(pool.query("SELECT 1")).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(STORE_POOL_LIMITS.query_timeout + 5_000);
  } finally {
    await relay.close();
    await pool.end().catch(() => undefined);
    await db.dispose();
  }
}, 60_000);
