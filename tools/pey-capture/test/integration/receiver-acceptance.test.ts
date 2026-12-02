import { expect, test } from "vitest";
import { createCaptureReceiver } from "../../src/receiver.js";
import { postgresCaptureStore } from "../../src/store.js";
import { database, listen, openForTest, options, RAW, signedHeaders } from "../support/fixtures.js";

test("captures and acknowledges a signed message over HTTP while preserving one encrypted copy", async () => {
  const db = await database();
  const observer = await db.pool.connect();
  const server = await listen(createCaptureReceiver(await options(postgresCaptureStore(db.pool))));
  try {
    const headers = signedHeaders(RAW);
    for (const count of [1, 2]) {
      const response = await fetch(server.url, { method: "POST", headers, body: Uint8Array.from(RAW) });
      expect(response.status).toBe(204);
      const { rows } = await observer.query<{ envelope: Buffer; delivery_count: number }>(
        "SELECT envelope, delivery_count FROM capture_notices",
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]?.delivery_count).toBe(count);
      const envelope = rows[0]?.envelope ?? Buffer.alloc(0);
      expect(envelope.includes(RAW)).toBe(false);
      expect(await openForTest(envelope)).toMatchObject({ body: RAW.toString("base64") });
    }
  } finally {
    await server.close();
    observer.release();
    await db.dispose();
  }
});
