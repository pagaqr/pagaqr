import { createDecipheriv, constants, privateDecrypt } from "node:crypto";
import type { AddressInfo } from "node:net";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { Webhook } from "standardwebhooks";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import { openCampaign } from "../../src/campaign.js";
import { migrateCapture } from "../../src/database.js";
import { CAPTURE_PATH } from "../../src/protocol.js";
import type { CaptureStore, ReceiverOptions } from "../../src/protocol.js";

export const TEST_SECRET = "whsec_" + Buffer.alloc(32, 41).toString("base64");
export const CAMPAIGN = "synthetic-campaign";
export const WEBHOOK_ID = "msg_capture_fixture";
export const RAW = Buffer.from('{ "amount":0.01, "example":"private-body-canary" }');

export const keys = crypto.subtle.generateKey(
  { name: "RSA-OAEP", modulusLength: 2048, publicExponent: Uint8Array.of(1, 0, 1), hash: "SHA-256" },
  true,
  ["encrypt", "decrypt"],
);

export async function options(store: CaptureStore): Promise<ReceiverOptions> {
  return {
    campaignId: CAMPAIGN,
    webhookSecrets: [TEST_SECRET],
    publicKey: (await keys).publicKey,
    fingerprintKey: Buffer.alloc(32, 11),
    store,
  };
}

export function signedHeaders(
  body: Buffer,
  id = WEBHOOK_ID,
  secret = TEST_SECRET,
  timestamp = new Date(),
): Headers {
  return new Headers({
    "content-type": "application/json",
    "webhook-id": id,
    "webhook-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
    "webhook-signature": new Webhook(secret).sign(id, timestamp, body),
  });
}

export function notice(body = RAW, headers = signedHeaders(body)): Request {
  return new Request("http://localhost" + CAPTURE_PATH, {
    method: "POST",
    headers,
    body: Uint8Array.from(body),
  });
}

export async function database() {
  const db = await isolatedDatabase();
  try {
    await migrateCapture(db.pool);
    const now = Date.now();
    await openCampaign(db.pool, CAMPAIGN, new Date(now - 1000), new Date(now + 3_600_000));
    return db;
  } catch (cause) {
    await db.dispose();
    throw cause;
  }
}

export async function listen(fetchHandler: (request: Request) => Promise<Response>) {
  const server = createServer((incoming, response) => {
    const headers = new Headers();
    for (let index = 0; index < incoming.rawHeaders.length; index += 2) {
      headers.append(incoming.rawHeaders[index] ?? "", incoming.rawHeaders[index + 1] ?? "");
    }
    const method = incoming.method ?? "GET";
    const init: RequestInit & { duplex?: "half" } = { method, headers };
    if (method !== "GET" && method !== "HEAD") {
      init.body = Readable.toWeb(incoming) as ReadableStream<Uint8Array>;
      init.duplex = "half";
    }
    const request = new Request(new URL(incoming.url ?? "/", "http://localhost"), init);
    void fetchHandler(request).then(
      (result) => {
        response.writeHead(result.status).end();
      },
      () => {
        response.writeHead(500).end();
      },
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: "http://127.0.0.1:" + (server.address() as AddressInfo).port + CAPTURE_PATH,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

export async function openForTest(envelope: Buffer, campaign = CAMPAIGN, id = WEBHOOK_ID): Promise<unknown> {
  const sealed = JSON.parse(envelope.toString("utf8")) as { key: string; iv: string; data: string };
  const der = Buffer.from(await crypto.subtle.exportKey("pkcs8", (await keys).privateKey));
  const key = privateDecrypt(
    { key: der, format: "der", type: "pkcs8", padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
    Buffer.from(sealed.key, "base64"),
  );
  const payload = Buffer.from(sealed.data, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key, Buffer.from(sealed.iv, "base64"));
  cipher.setAAD(Buffer.from(JSON.stringify([1, campaign, id])));
  cipher.setAuthTag(payload.subarray(-16));
  return JSON.parse(
    Buffer.concat([cipher.update(payload.subarray(0, -16)), cipher.final()]).toString("utf8"),
  );
}
