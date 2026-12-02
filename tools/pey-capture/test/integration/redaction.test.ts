import { createPrivateKey } from "node:crypto";
import { mkdtemp, readFile, readdir, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Webhook } from "standardwebhooks";
import { expect, test } from "vitest";
import { redactCapture, redactFile } from "../../src/offline.js";
import { FIXTURE_BODY, keyPair, privateKeyBytes, sealed } from "../support/campaign-fixtures.js";
import { signedHeaders, TEST_SECRET } from "../support/fixtures.js";

test("preserves the original numeric literals and token order", async () => {
  const key = await privateKeyBytes();
  const output = (await redactCapture(await sealed(), key)).toString("utf8");
  const again = (await redactCapture(await sealed(), key)).toString("utf8");
  expect(output).toBe(again);
  expect(output).toMatch(/^\{ "type":"codi\.qr\.payment_received", "amount":0\.0100e\+0, "apiKeyId":/);
  expect(output).toContain(',"accountType":40,"name":"PAGADOR SINTETICO"');
  expect(output).toContain(', "concept":');
  expect(output).toContain(',\n "transactionId":');
  expect(output).toContain(',"externalMetadata":{"orderId":');
  const sanitized = JSON.parse(output) as {
    apiKeyId: string;
    transactionId: string;
    metadata: { clabe: string; bankCode: number; trackingKey: string };
  };
  expect(sanitized.transactionId).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
  expect(sanitized.transactionId).toBe(sanitized.apiKeyId);
  expect(sanitized.metadata).toMatchObject({ clabe: "000000000000000000", bankCode: 99999 });
  expect(sanitized.metadata.trackingKey).toMatch(/^[0-9A-Z]{7}$/);
  for (const value of [
    "646180123456789019",
    "ABC1234",
    "01ARZ3NDEKTSV4RRFFQ69G5FAV",
    "consented-person",
    "private@",
    "person-private-name",
    "webhook-signature",
  ]) {
    expect(output).not.toContain(value);
  }
  const safe = Buffer.from(output);
  const headers = Object.fromEntries(signedHeaders(safe));
  expect(new Webhook(TEST_SECRET).verify(safe, headers)).toEqual(sanitized);
});

test("writes only a complete fixture after successful offline classification", async () => {
  const directory = await mkdtemp(join(tmpdir(), "capture-redaction-test-"));
  const input = join(directory, "encrypted.json");
  const output = join(directory, "fixture.json");
  const keyPath = join(directory, "synthetic.pem");
  try {
    const key = createPrivateKey({ key: await privateKeyBytes(), type: "pkcs8", format: "der" });
    await writeFile(keyPath, key.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
    const unknown = Buffer.from(FIXTURE_BODY.toString().replace('"clabe":', '"unknown":'));
    await writeFile(input, JSON.stringify(await sealed(unknown)));
    await expect(redactFile(input, keyPath, output)).rejects.toThrow();
    expect((await readdir(directory)).sort()).toEqual(["encrypted.json", "synthetic.pem"]);
    await writeFile(input, JSON.stringify(await sealed()));
    await redactFile(input, keyPath, output);
    expect(await readFile(output, "utf8")).toContain("0.0100e+0");
    expect(await readFile(output, "utf8")).not.toContain("consented-person");
    await expect(redactFile(input, keyPath, output)).rejects.toThrow();
  } finally {
    for (const file of await readdir(directory)) await unlink(join(directory, file));
    await rmdir(directory);
  }
});

test("rejects unknown nested keys and escaped duplicates without emitting a fixture", async () => {
  const key = await privateKeyBytes();
  for (const text of [
    FIXTURE_BODY.toString().replace('"bankCode":40012', '"bankCode":40012,"privateUnknown":"payload-canary"'),
    FIXTURE_BODY.toString().replace('"amount":0.0100e+0', '"amount":0.0100e+0,"am\\u006funt":2'),
    FIXTURE_BODY.toString().replace('"orderId":"12345678"', '"orderId":{"privateUnknown":"payload-canary"}'),
    '{"type":"codi.qr.payment_received","amount":001}',
  ]) {
    await expect(redactCapture(await sealed(Buffer.from(text)), key)).rejects.toThrow(
      /Unable to redact capture/,
    );
  }
});

test("rejects the wrong private key, tampered ciphertext and export past its cutover", async () => {
  const capture = await sealed();
  const key = await privateKeyBytes();
  await expect(redactCapture(capture, await privateKeyBytes(keyPair()))).rejects.toThrow();
  const envelope = JSON.parse(Buffer.from(capture.envelope, "base64").toString("utf8")) as { data: string };
  const data = Buffer.from(envelope.data, "base64");
  data.writeUInt8(data.readUInt8(0) ^ 1, 0);
  envelope.data = data.toString("base64");
  const tampered = { ...capture, envelope: Buffer.from(JSON.stringify(envelope)).toString("base64") };
  await expect(redactCapture(tampered, key)).rejects.toThrow();
  await expect(redactCapture(capture, key, () => Date.parse(capture.expiresAt))).rejects.toThrow();
  const forged = {
    ...capture,
    expiresAt: new Date(Date.parse(capture.expiresAt) + 86_400_000).toISOString(),
  };
  await expect(redactCapture(forged, key, () => Date.parse(capture.expiresAt))).rejects.toThrow();
});
