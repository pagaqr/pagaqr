import type { webcrypto } from "node:crypto";
import { Pool } from "pg";
import { createCaptureReceiver } from "./receiver.js";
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
  process.stdout.write(JSON.stringify(event) + "\n");
}

export async function receiverFromEnvironment(
  env: NodeJS.ProcessEnv,
): Promise<ReturnType<typeof createCaptureReceiver>> {
  if (env["VERCEL"] === "1" && env["VERCEL_ENV"] !== "production") return createCaptureReceiver();
  const campaignId = env["CAPTURE_CAMPAIGN_ID"];
  const databaseUrl = env["DATABASE_URL"];
  const activeSecret = env["PEY_WEBHOOK_SECRET"];
  const publicPem = env["CAPTURE_PUBLIC_KEY_PEM"];
  const fingerprintHex = env["CAPTURE_FINGERPRINT_KEY"];
  if (
    !campaignId ||
    !databaseUrl ||
    !activeSecret ||
    !publicPem ||
    !/^[a-f0-9]{64}$/i.test(fingerprintHex ?? "")
  )
    return createCaptureReceiver();
  try {
    const database = new URL(databaseUrl);
    if (!["postgres:", "postgresql:"].includes(database.protocol)) return createCaptureReceiver();
    if (env["VERCEL"] === "1") {
      const [sslMode, ...additional] = database.searchParams.getAll("sslmode");
      if (sslMode !== "verify-full" || additional.length) return createCaptureReceiver();
    }
    const publicKey = await importCampaignPublicKey(publicPem);
    const pool = new Pool({
      connectionString: databaseUrl,
      max: 2,
      connectionTimeoutMillis: 3000,
      statement_timeout: 8000,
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
    return createCaptureReceiver({
      campaignId,
      publicKey,
      fingerprintKey: Buffer.from(fingerprintHex ?? "", "hex"),
      webhookSecrets: [activeSecret],
      store: postgresCaptureStore(pool),
      log: writeCaptureEvent,
    });
  } catch {
    return createCaptureReceiver();
  }
}
