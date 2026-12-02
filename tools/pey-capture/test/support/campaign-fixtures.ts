import { sealCapture } from "../../src/envelope.js";
import type { EncryptedCapture } from "../../src/campaign.js";
import { CAMPAIGN, keys, signedHeaders, WEBHOOK_ID } from "./fixtures.js";

export const FIXTURE_BODY = Buffer.from(
  '{ "type":"codi.qr.payment_received", "amount":0.0100e+0, "apiKeyId":"01ARZ3NDEKTSV4RRFFQ69G5FAV", "bankAccountId":"01ARZ3NDEKTSV4RRFFQ69G5FAX",\n' +
    ' "transactionId":"01ARZ3NDEKTSV4RRFFQ69G5FAV", "concept":"person-private-name", "codiQrId":"abcd1234ef", "numRef":"65432", "datePaid":1790000000,\n' +
    ' "metadata":{"clabe":"646180123456789019","trackingKey":"ABC1234","bankCode":40012,"accountType":40,"name":"consented-person","externalMetadata":{"orderId":"12345678","customerEmail":"private@example.invalid"}} }',
);

export async function privateKeyBytes(pair = keys): Promise<Buffer> {
  return Buffer.from(await crypto.subtle.exportKey("pkcs8", (await pair).privateKey));
}

export function keyPair() {
  return crypto.subtle.generateKey(
    { name: "RSA-OAEP", modulusLength: 2048, publicExponent: Uint8Array.of(1, 0, 1), hash: "SHA-256" },
    true,
    ["encrypt", "decrypt"],
  );
}

export async function sealed(body = FIXTURE_BODY, now = Date.now()): Promise<EncryptedCapture> {
  const signed = signedHeaders(body);
  const expiresAt = new Date(now + 60_000).toISOString();
  const envelope = await sealCapture((await keys).publicKey, CAMPAIGN, WEBHOOK_ID, {
    body: body.toString("base64"),
    contentType: "application/json",
    receivedAt: new Date(now).toISOString(),
    expiresAt,
    signedHeaders: {
      "webhook-id": WEBHOOK_ID,
      "webhook-signature": signed.get("webhook-signature") ?? "",
      "webhook-timestamp": signed.get("webhook-timestamp") ?? "",
    },
  });
  return {
    v: 1,
    campaignId: CAMPAIGN,
    webhookId: WEBHOOK_ID,
    expiresAt,
    envelope: envelope.toString("base64"),
  };
}
