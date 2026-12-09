import type { webcrypto } from "node:crypto";
import { Pool } from "pg";
import { createCaptureReceiver } from "./receiver.js";
import { CAPTURE_ID } from "./protocol.js";
import type { CaptureEvent } from "./protocol.js";
import { postgresCaptureStore } from "./store.js";

export async function importCampaignPublicKey(pem: string): Promise<CryptoKey> {
  const match = /^-----BEGIN PUBLIC KEY-----\r?\n([\sA-Za-z0-9+/=]+)-----END PUBLIC KEY-----\s*$/.exec(pem);
  if (!match?.[1]) throw new Error("Capture requires a PEM SPKI public key");
  const key = await crypto.subtle.importKey(
    "spki",
    Uint8Array.from(Buffer.from(match[1].replace(/\s/g, ""), "base64")),
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"],
  );
  if ((key.algorithm as webcrypto.RsaHashedKeyAlgorithm).modulusLength < 2048)
    throw new Error("Capture requires RSA with at least 2048 bits");
  return key;
}

export function writeCaptureEvent(event: CaptureEvent): void {
  writeJournal(event);
}

function writeJournal(event: object): void {
  process.stdout.write(
    JSON.stringify({ ...event, component: "capture", occurredAt: new Date().toISOString() }) + "\n",
  );
}

export function capturePool(env: NodeJS.ProcessEnv): Pool | undefined {
  const connectionString = env["DATABASE_URL"];
  if (!connectionString) return undefined;
  const database = new URL(connectionString);
  if (!["postgres:", "postgresql:"].includes(database.protocol)) return undefined;
  if (env["VERCEL"] === "1" || env["VERCEL_ENV"] !== undefined) {
    const [sslMode, ...additional] = database.searchParams.getAll("sslmode");
    if (sslMode !== "verify-full" || additional.length) return undefined;
  }
  const pool = new Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: 3000,
    statement_timeout: 8000,
    // The server enforces statement_timeout; a connection that stops answering is bounded here instead.
    query_timeout: 12000,
    idleTimeoutMillis: 10000,
  });
  pool.on("error", () =>
    writeCaptureEvent({
      evento: "pey_capture",
      resultado: "storage_error",
      ms: 0,
      error: { name: "CaptureStorageError" },
    }),
  );
  return pool;
}

export function productionHost(env: NodeJS.ProcessEnv): string | undefined {
  const host = env["CAPTURE_PUBLIC_HOST"];
  return env["VERCEL_ENV"] === "production" && host && /^[a-z0-9][a-z0-9.-]+$/.test(host) ? host : undefined;
}

/**
 * Rejects requests outside the configured production host with an empty 404.
 * Logs only booleans and the deployment kind so the rejection can be diagnosed
 * without echoing request-controlled values.
 */
export function rejectForeignHost(request: Request, env: NodeJS.ProcessEnv): Response | undefined {
  const host = productionHost(env);
  const requestHost = new URL(request.url).hostname;
  if (host && requestHost === host) return undefined;
  const deployment = env["VERCEL_ENV"];
  writeJournal({
    evento: "pey_capture_host_rejected",
    vercel_env:
      deployment === "production" || deployment === "preview" || deployment === "development"
        ? deployment
        : deployment === undefined
          ? "missing"
          : "other",
    host_configured: Boolean(host),
    request_host_matches: Boolean(host) && requestHost === host,
    request_host_is_deployment: env["VERCEL_URL"] !== undefined && requestHost === env["VERCEL_URL"],
    forwarded_host_matches: Boolean(host) && request.headers.get("x-forwarded-host") === host,
  });
  return new Response(null, { status: 404 });
}

export async function receiverFromEnvironment(
  env: NodeJS.ProcessEnv,
): Promise<ReturnType<typeof createCaptureReceiver>> {
  const deployed = env["VERCEL"] === "1" || env["VERCEL_ENV"] !== undefined;
  const host = productionHost(env);
  if (deployed && !host) return createCaptureReceiver();
  const campaignId = env["CAPTURE_CAMPAIGN_ID"];
  const activeSecret = env["PEY_WEBHOOK_SECRET"];
  const previous = env["PEY_PREVIOUS_WEBHOOK_SECRET"];
  const previousUntil = env["PEY_PREVIOUS_SECRET_UNTIL"];
  const publicPem = env["CAPTURE_PUBLIC_KEY_PEM"];
  const fingerprintHex = env["CAPTURE_FINGERPRINT_KEY"];
  if (
    !campaignId ||
    !CAPTURE_ID.test(campaignId) ||
    !activeSecret ||
    !publicPem ||
    !/^[a-f0-9]{64}$/i.test(fingerprintHex ?? "")
  )
    return createCaptureReceiver();
  if (Boolean(previous) !== Boolean(previousUntil)) return createCaptureReceiver();
  const deadline = previousUntil ? Date.parse(previousUntil) : undefined;
  if (deadline !== undefined && (!Number.isFinite(deadline) || !previousUntil?.endsWith("Z")))
    return createCaptureReceiver();
  try {
    const publicKey = await importCampaignPublicKey(publicPem);
    const pool = capturePool(env);
    if (!pool) return createCaptureReceiver();
    const receive = createCaptureReceiver({
      campaignId,
      publicKey,
      fingerprintKey: Buffer.from(fingerprintHex ?? "", "hex"),
      webhookSecrets: previous ? [activeSecret, previous] : [activeSecret],
      ...(deadline === undefined ? {} : { previousSecretExpiresAt: deadline }),
      store: postgresCaptureStore(pool),
      log: writeCaptureEvent,
    });
    if (!deployed) return receive;
    return async (request) =>
      new URL(request.url).hostname === host ? receive(request) : new Response(null, { status: 404 });
  } catch {
    return createCaptureReceiver();
  }
}
