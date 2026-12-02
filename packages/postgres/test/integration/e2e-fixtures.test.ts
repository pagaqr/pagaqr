import type { AddressInfo } from "node:net";
import { expect, test } from "vitest";
import { createFetchTestServer, withAttemptBarrier } from "./support/e2e-fixtures.js";

test("releases the attempt barrier if the work fails", async () => {
  const failure = new Error("fixture work failed");
  let transactionOpen = false;
  let borrowed = true;
  const client = {
    query: (sql: string) => {
      if (sql === "BEGIN") transactionOpen = true;
      if (sql === "COMMIT") transactionOpen = false;
      return Promise.resolve();
    },
    release: () => {
      borrowed = false;
    },
  };
  await expect(withAttemptBarrier(client, "attempt", () => Promise.reject(failure))).rejects.toBe(failure);
  expect({ transactionOpen, borrowed }).toEqual({ transactionOpen: false, borrowed: false });
});

test("discards a barrier client if committing fails", async () => {
  const failure = new Error("fixture commit failed");
  let discarded = false;
  const client = {
    query: (sql: string) => (sql === "COMMIT" ? Promise.reject(failure) : Promise.resolve()),
    release: (destroy?: boolean) => {
      discarded = destroy === true;
    },
  };
  await expect(withAttemptBarrier(client, "attempt", () => Promise.resolve())).rejects.toBe(failure);
  expect(discarded).toBe(true);
});

test("ends the HTTP response when the Fetch handler rejects", async () => {
  const server = createFetchTestServer(() => Promise.reject(new Error("fixture handler failed")));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address() as AddressInfo;
    const status = await fetch(`http://127.0.0.1:${String(port)}/notice`, {
      signal: AbortSignal.timeout(2000),
    }).then(
      (response) => response.status,
      (error: unknown) => error,
    );
    expect(status).toBe(503);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
