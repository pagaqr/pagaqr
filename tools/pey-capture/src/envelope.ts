import type { SignedHeaders } from "./protocol.js";

export interface CapturePayload {
  body: string;
  signedHeaders: SignedHeaders;
  contentType: string | null;
  receivedAt: string;
  expiresAt?: string;
}

export function envelopeAad(campaignId: string, webhookId: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify([1, campaignId, webhookId]));
}

export async function sealCapture(
  publicKey: CryptoKey,
  campaignId: string,
  webhookId: string,
  payload: CapturePayload,
): Promise<Buffer> {
  const { subtle } = crypto;
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  try {
    const key = await subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
    const [data, wrapped] = await Promise.all([
      subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: envelopeAad(campaignId, webhookId), tagLength: 128 },
        key,
        new TextEncoder().encode(JSON.stringify(payload)),
      ),
      subtle.encrypt({ name: "RSA-OAEP" }, publicKey, raw),
    ]);
    return Buffer.from(
      JSON.stringify({
        v: 1,
        key: Buffer.from(wrapped).toString("base64"),
        iv: Buffer.from(iv).toString("base64"),
        data: Buffer.from(data).toString("base64"),
      }),
    );
  } finally {
    raw.fill(0);
  }
}
