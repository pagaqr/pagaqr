import { createHmac } from "node:crypto";
import { Webhook } from "standardwebhooks";
import { sealCapture } from "./envelope.js";
import { CAPTURE_ID, CAPTURE_PATH, MAX_BODY_BYTES } from "./protocol.js";
import type { CaptureEvent, CaptureRecord, ReceiverOptions, SignedHeaders } from "./protocol.js";

const SIGNATURE_WINDOW_SECONDS = 300;

export function validWebhookSecret(value: string): boolean {
  if (!/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  const secret = Buffer.from(value.slice(6), "base64");
  return (
    secret.byteLength >= 24 &&
    secret.byteLength <= 64 &&
    secret.toString("base64").replace(/=+$/, "") === value.slice(6).replace(/=+$/, "")
  );
}

async function readBounded(request: Request): Promise<Buffer | null> {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    void request.body?.cancel().catch(() => undefined);
    return null;
  }
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return Buffer.concat(chunks, size);
      const value: unknown = chunk.value;
      if (!(value instanceof Uint8Array)) throw new TypeError("The request body must stream bytes");
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

function readSignedHeaders(headers: Headers): SignedHeaders | undefined {
  const id = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  const signature = headers.get("webhook-signature");
  if (!id || !timestamp || !signature) return undefined;
  return { "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": signature };
}

function verifies(candidates: readonly Webhook[], bytes: Buffer, headers: SignedHeaders): boolean {
  return candidates.some((candidate) => {
    try {
      candidate.verify(bytes, headers, { jsonParse: false });
      return true;
    } catch {
      return false;
    }
  });
}

export function createCaptureReceiver(options?: ReceiverOptions): (request: Request) => Promise<Response> {
  const clock = options?.clock ?? Date.now;
  const deadline = options?.previousSecretExpiresAt;
  if (
    !options ||
    !CAPTURE_ID.test(options.campaignId) ||
    options.fingerprintKey.byteLength !== 32 ||
    options.publicKey.type !== "public" ||
    options.publicKey.algorithm.name !== "RSA-OAEP" ||
    options.webhookSecrets.length === 0 ||
    options.webhookSecrets.length > 2 ||
    !options.webhookSecrets.every(validWebhookSecret) ||
    (options.webhookSecrets.length === 2) !== (deadline !== undefined) ||
    (deadline !== undefined && (!Number.isFinite(deadline) || deadline - clock() > 300_000))
  ) {
    return () => Promise.resolve(new Response(null, { status: 503 }));
  }
  const [active, previous] = options.webhookSecrets.map((secret) => new Webhook(secret));
  if (!active) return () => Promise.resolve(new Response(null, { status: 503 }));
  const log = options.log ?? (() => undefined);

  return async (request) => {
    const start = clock();
    function respond(
      status: number,
      resultado: string,
      webhookId?: string,
      error?: NonNullable<CaptureEvent["error"]>["name"],
    ): Response {
      log({
        evento: "pey_capture",
        resultado,
        ms: Math.max(0, clock() - start),
        ...(webhookId ? { webhook_id: webhookId } : {}),
        ...(error ? { error: { name: error } } : {}),
      });
      return new Response(null, { status, ...(status === 405 ? { headers: { Allow: "POST" } } : {}) });
    }
    if (new URL(request.url).pathname !== CAPTURE_PATH) return respond(404, "route_not_found");
    if (request.method !== "POST") return respond(405, "method_not_allowed");
    let bytes: Buffer | null;
    try {
      bytes = await readBounded(request);
    } catch {
      return respond(400, "read_error", undefined, "CaptureReadError");
    }
    if (!bytes) return respond(413, "body_too_large");

    const headers = readSignedHeaders(request.headers);
    if (!headers) return respond(401, "signature_missing");
    const id = headers["webhook-id"];
    const timestamp = headers["webhook-timestamp"];
    if (!CAPTURE_ID.test(id) || !/^(0|[1-9]\d{0,11})$/.test(timestamp))
      return respond(401, "signature_invalid");
    if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > SIGNATURE_WINDOW_SECONDS)
      return respond(401, "signature_stale");
    const permitted =
      previous && deadline !== undefined && clock() < deadline ? [active, previous] : [active];
    if (!verifies(permitted, bytes, headers)) return respond(401, "signature_invalid");

    let expiresAt: Date | undefined;
    if (options.store.campaignExpiry) {
      try {
        expiresAt = await options.store.campaignExpiry(options.campaignId);
        if (!expiresAt) return respond(410, "closed", id);
      } catch {
        return respond(503, "storage_error", id, "CaptureStorageError");
      }
    }
    let record: CaptureRecord;
    try {
      const receivedAt = new Date(start);
      const sealed = await sealCapture(options.publicKey, options.campaignId, id, {
        body: bytes.toString("base64"),
        signedHeaders: headers,
        contentType: request.headers.get("content-type"),
        receivedAt: receivedAt.toISOString(),
        ...(expiresAt ? { expiresAt: expiresAt.toISOString() } : {}),
      });
      record = {
        campaignId: options.campaignId,
        webhookId: id,
        receivedAt,
        fingerprint: createHmac("sha256", options.fingerprintKey).update(bytes).digest(),
        envelope: sealed,
      };
    } catch {
      return respond(503, "encryption_error", id, "CaptureEncryptionError");
    }
    try {
      const outcome = await options.store.save(record);
      return respond(outcome === "closed" ? 410 : 204, outcome, id);
    } catch {
      return respond(503, "storage_error", id, "CaptureStorageError");
    }
  };
}
