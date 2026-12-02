import { createHash, createPrivateKey } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { EncryptedCapture } from "./campaign.js";
import { envelopeAad } from "./envelope.js";
import { writeNewFile } from "./publication.js";
import { CAPTURE_ID, MAX_BODY_BYTES } from "./protocol.js";
import { redactTokens } from "./redact-tokens.js";

function bytes(value: unknown, max: number): Uint8Array<ArrayBuffer> {
  if (typeof value !== "string" || value.length > Math.ceil(max / 3) * 4)
    throw new Error("Invalid encoded capture");
  const decoded = Buffer.from(value, "base64");
  if (decoded.byteLength > max || decoded.toString("base64") !== value)
    throw new Error("Invalid encoded capture");
  return Uint8Array.from(decoded);
}

export async function redactCapture(
  capture: EncryptedCapture,
  privateKey: Buffer,
  clock: () => number = Date.now,
): Promise<Buffer> {
  const decoder = new TextDecoder("utf8", { fatal: true, ignoreBOM: true });
  try {
    const expiresAt = Date.parse(capture.expiresAt);
    if (
      capture.v !== 1 ||
      !CAPTURE_ID.test(capture.campaignId) ||
      !CAPTURE_ID.test(capture.webhookId) ||
      !Number.isFinite(expiresAt) ||
      clock() >= expiresAt
    )
      throw new Error("Capture is outside its authorized window");
    const sealed = JSON.parse(decoder.decode(bytes(capture.envelope, 150_000))) as {
      v?: unknown;
      key?: unknown;
      iv?: unknown;
      data?: unknown;
    };
    const iv = bytes(sealed.iv, 12);
    if (sealed.v !== 1 || iv.byteLength !== 12) throw new Error("Invalid capture envelope");
    const { subtle } = crypto;
    const rsa = await subtle.importKey(
      "pkcs8",
      Uint8Array.from(privateKey),
      {
        name: "RSA-OAEP",
        hash: "SHA-256",
      },
      false,
      ["decrypt"],
    );
    const raw = new Uint8Array(await subtle.decrypt("RSA-OAEP", rsa, bytes(sealed.key, 1024)));
    const seed = createHash("sha256").update("pagaqr-fixture-v1\0").update(privateKey).digest();
    try {
      if (raw.byteLength !== 32) throw new Error("Invalid capture encryption key");
      const key = await subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
      const plaintext = new Uint8Array(
        await subtle.decrypt(
          {
            name: "AES-GCM",
            iv,
            additionalData: envelopeAad(capture.campaignId, capture.webhookId),
            tagLength: 128,
          },
          key,
          bytes(sealed.data, 110_000),
        ),
      );
      try {
        const payload = JSON.parse(decoder.decode(plaintext)) as { body?: unknown; expiresAt?: unknown };
        if (payload.expiresAt !== capture.expiresAt)
          throw new Error("Capture cutoff does not match the envelope");
        const body = bytes(payload.body, MAX_BODY_BYTES);
        try {
          const text = decoder.decode(body);
          if (clock() >= expiresAt) throw new Error("Capture is outside its authorized window");
          return Buffer.from(redactTokens(text, seed));
        } finally {
          body.fill(0);
        }
      } finally {
        plaintext.fill(0);
      }
    } finally {
      raw.fill(0);
      seed.fill(0);
    }
  } catch {
    throw new Error("Unable to redact capture");
  }
}

export async function redactFile(input: string, keyPath: string, output: string): Promise<void> {
  const encrypted = JSON.parse(await readFile(input, "utf8")) as EncryptedCapture;
  const pem = await readFile(keyPath);
  try {
    const key = createPrivateKey(pem).export({ format: "der", type: "pkcs8" });
    try {
      const sanitized = await redactCapture(encrypted, key);
      await writeNewFile(output, sanitized);
    } finally {
      key.fill(0);
    }
  } finally {
    pem.fill(0);
  }
}
