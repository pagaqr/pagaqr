import { readFile } from "node:fs/promises";
import { expect, test, vi } from "vitest";
import { createCaptureReceiver } from "../../src/receiver.js";
import { CAPTURE_PATH, MAX_BODY_BYTES } from "../../src/protocol.js";
import { receiverFromEnvironment, writeCaptureEvent } from "../../src/runtime.js";
import type { CaptureEvent, CaptureRecord } from "../../src/protocol.js";
import {
  keys,
  notice,
  openForTest,
  options,
  RAW,
  signedHeaders,
  TEST_SECRET,
  WEBHOOK_ID,
} from "../support/fixtures.js";
import { inspectPublicArchives } from "../support/public-archives.js";

async function deployedEnvironment(sslMode = "verify-full", deployment = "production") {
  const spki = Buffer.from(await crypto.subtle.exportKey("spki", (await keys).publicKey)).toString("base64");
  return {
    VERCEL_ENV: deployment,
    CAPTURE_PUBLIC_HOST: "localhost",
    DATABASE_URL: "postgresql://test:synthetic@localhost/local?sslmode=" + sslMode,
    PEY_WEBHOOK_SECRET: TEST_SECRET,
    CAPTURE_CAMPAIGN_ID: "synthetic-campaign",
    CAPTURE_PUBLIC_KEY_PEM: "-----BEGIN PUBLIC KEY-----\n" + spki + "\n-----END PUBLIC KEY-----",
    CAPTURE_FINGERPRINT_KEY: "ab".repeat(32),
  };
}

async function routeStatus(env: NodeJS.ProcessEnv): Promise<number> {
  const receive = await receiverFromEnvironment(env);
  return (await receive(new Request("http://localhost" + CAPTURE_PATH))).status;
}

async function fixture() {
  const records: CaptureRecord[] = [];
  const events: CaptureEvent[] = [];
  const config = await options({
    save(record) {
      records.push(record);
      return Promise.resolve("stored");
    },
  });
  const receive = createCaptureReceiver({ ...config, log: (event) => events.push(event) });
  return { config, receive, records, events };
}

test("accepts only the capture route and bounds both declared and streamed bytes", async () => {
  const { receive, records } = await fixture();
  expect((await receive(new Request("http://localhost/other", { method: "POST" }))).status).toBe(404);
  expect((await receive(new Request("http://localhost" + CAPTURE_PATH))).status).toBe(405);
  const boundary = Buffer.alloc(MAX_BODY_BYTES, "a");
  const over = Buffer.concat([boundary, Buffer.from("a")]);
  expect(notice(over).headers.has("content-length")).toBe(false);
  expect((await receive(notice(over))).status).toBe(413);
  const headers = signedHeaders(boundary);
  headers.set("content-length", String(MAX_BODY_BYTES + 1));
  expect((await receive(notice(boundary, headers))).status).toBe(413);
  expect(records).toHaveLength(0);
  expect((await receive(notice(boundary))).status).toBe(204);
  expect(records).toHaveLength(1);
  expect(await openForTest(records[0]?.envelope ?? Buffer.alloc(0))).toMatchObject({
    body: boundary.toString("base64"),
  });
});

test("fails closed without configuration and accepts only fresh signatures over raw bytes", async () => {
  const { receive, records, events, config } = await fixture();
  expect((await createCaptureReceiver()(notice())).status).toBe(503);
  expect((await createCaptureReceiver({ ...config, webhookSecrets: [] })(notice())).status).toBe(503);
  const headers = signedHeaders(RAW, "private-header-canary");
  const missing = new Headers(headers);
  missing.delete("webhook-signature");
  expect((await receive(notice(RAW, missing))).status).toBe(401);
  expect((await receive(notice(Buffer.from("{}"), headers))).status).toBe(401);
  const stale = signedHeaders(RAW, "private-header-canary", undefined, new Date(Date.now() - 302_000));
  expect((await receive(notice(RAW, stale))).status).toBe(401);
  expect(events.map(({ resultado }) => resultado)).toEqual([
    "signature_missing",
    "signature_invalid",
    "signature_stale",
  ]);
  expect(JSON.stringify(events)).not.toContain("private-header-canary");
  expect(records).toHaveLength(0);
  expect((await receive(notice(Buffer.from("signed but not JSON")))).status).toBe(204);
});

test("persists an encrypted envelope without storing cleartext", async () => {
  const { receive, records } = await fixture();
  const headers = signedHeaders(RAW);
  expect((await receive(notice(RAW, headers))).status).toBe(204);
  expect((await receive(notice(RAW, headers))).status).toBe(204);
  expect(records).toHaveLength(2);
  const first = records[0];
  if (!first) throw new Error("Capture record missing");
  expect(Object.keys(first).sort()).toEqual([
    "campaignId",
    "envelope",
    "fingerprint",
    "receivedAt",
    "webhookId",
  ]);
  expect(first.envelope.includes(RAW)).toBe(false);
  expect(first.envelope.toString("utf8")).not.toContain(headers.get("webhook-signature"));
  expect(first.envelope.equals(records[1]?.envelope ?? Buffer.alloc(0))).toBe(false);
  expect(await openForTest(first.envelope)).toEqual({
    body: RAW.toString("base64"),
    contentType: "application/json",
    receivedAt: first.receivedAt.toISOString(),
    signedHeaders: {
      "webhook-id": WEBHOOK_ID,
      "webhook-timestamp": headers.get("webhook-timestamp"),
      "webhook-signature": headers.get("webhook-signature"),
    },
  });
  await expect(openForTest(first.envelope, "different-campaign")).rejects.toThrow();
  await expect(openForTest(first.envelope, undefined, "different-notice")).rejects.toThrow();
  const modified = JSON.parse(first.envelope.toString("utf8")) as { data: string };
  const ciphertext = Buffer.from(modified.data, "base64");
  ciphertext.writeUInt8(ciphertext.readUInt8(0) ^ 1, 0);
  modified.data = ciphertext.toString("base64");
  await expect(openForTest(Buffer.from(JSON.stringify(modified)))).rejects.toThrow();
});

test("logs only the allowed fields on capture, failed signature and unavailable storage", async () => {
  let available = true;
  const config = await options({
    save: () =>
      available
        ? Promise.resolve("stored")
        : Promise.reject(new Error("postgres://app:private-db-canary@example.invalid")),
  });
  const receive = createCaptureReceiver({ ...config, log: writeCaptureEvent });
  let printed = "";
  const out = vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
    printed += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
    return true;
  });
  const err = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  try {
    expect((await receive(notice())).status).toBe(204);
    expect(
      (await receive(notice(RAW, signedHeaders(Buffer.from("bad"), "untrusted-header-canary")))).status,
    ).toBe(401);
    available = false;
    expect((await receive(notice())).status).toBe(503);
    expect(err).not.toHaveBeenCalled();
  } finally {
    out.mockRestore();
    err.mockRestore();
  }
  const events = printed
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as CaptureEvent & { component: string; occurredAt: string });
  expect(
    events.map(({ ms, component, occurredAt, ...event }) => {
      expect(ms).toBeGreaterThanOrEqual(0);
      expect(component).toBe("capture");
      expect(occurredAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      return event;
    }),
  ).toEqual([
    { evento: "pey_capture", resultado: "stored", webhook_id: WEBHOOK_ID },
    { evento: "pey_capture", resultado: "signature_invalid" },
    {
      evento: "pey_capture",
      resultado: "storage_error",
      webhook_id: WEBHOOK_ID,
      error: { name: "CaptureStorageError" },
    },
  ]);
  for (const canary of ["private-db-canary", "private-body-canary", "untrusted-header-canary", "whsec_"]) {
    expect(printed).not.toContain(canary);
  }
});

test("keeps the private deployment out of the SDK and rejects preview invocations", async () => {
  const production = await deployedEnvironment();
  const preview = { ...production, VERCEL_ENV: "preview" };
  expect(await routeStatus(production)).toBe(405);
  expect(await routeStatus(preview)).toBe(503);
  const api = (await import("../../api/pey-capture.js")).default;
  vi.stubEnv("VERCEL", undefined);
  for (const [name, value] of Object.entries(preview)) vi.stubEnv(name, value);
  try {
    expect((await api.fetch(notice())).status).toBe(404);
  } finally {
    vi.unstubAllEnvs();
  }
  const manifest = await readFile(new URL("../../package.json", import.meta.url), "utf8");
  expect(JSON.parse(manifest)).toHaveProperty("private", true);
});

test("logs why a foreign host was rejected without echoing request values", async () => {
  const api = (await import("../../api/pey-capture.js")).default;
  const lines: string[] = [];
  const write = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    lines.push(String(chunk));
    return true;
  });
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("CAPTURE_PUBLIC_HOST", "sonda.example");
  vi.stubEnv("VERCEL_URL", "localhost");
  try {
    const request = new Request("http://localhost" + CAPTURE_PATH, {
      method: "POST",
      headers: { "x-forwarded-host": "untrusted-forwarded-canary" },
    });
    expect((await api.fetch(request)).status).toBe(404);
  } finally {
    write.mockRestore();
    vi.unstubAllEnvs();
  }
  expect(lines.map((line): unknown => JSON.parse(line))).toMatchObject([
    {
      evento: "pey_capture_host_rejected",
      component: "capture",
      vercel_env: "production",
      host_configured: true,
      request_host_matches: false,
      request_host_is_deployment: true,
      forwarded_host_matches: false,
    },
  ]);
  expect(lines.join("")).not.toContain("untrusted-forwarded-canary");
});

test("keeps capture code and migrations out of every public tarball", () => {
  const archives = inspectPublicArchives();
  const names = archives.map(({ name }) => name);
  console.info("Packed and checked public archives: " + names.sort().join(", "));
  expect(names).toContain("pagaqr");
  expect(names).toContain("@pagaqr/postgres");
  expect(names).toContain("@pagaqr/check");
  for (const archive of archives) {
    expect(archive.files, archive.name).toBeGreaterThan(0);
    expect(archive.sbomIncluded, archive.name + " publishes its production SBOM").toBe(true);
    expect(archive.contamination, archive.name).toEqual([]);
  }
}, 120_000);

test("requires a single certificate-verifying TLS mode for the deployed receiver", async () => {
  expect(await routeStatus(await deployedEnvironment("verify-full&sslmode=disable"))).toBe(503);
});

test("rejects TLS require without certificate verification", async () => {
  expect(await routeStatus(await deployedEnvironment())).toBe(405);
  expect(await routeStatus(await deployedEnvironment("require"))).toBe(503);
});

test("ignores a forwarded host claim at both probe entry points", async () => {
  const receive = (await import("../../api/pey-capture.js")).default;
  const purge = (await import("../../api/capture-purge.js")).default;
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("CAPTURE_PUBLIC_HOST", "capture.example.test");
  vi.stubEnv("DATABASE_URL", undefined);
  vi.stubEnv("CAPTURE_CAMPAIGN_ID", undefined);
  const headers = { "x-forwarded-host": "capture.example.test" };
  try {
    const rejected = await Promise.all([
      receive.fetch(new Request("http://localhost" + CAPTURE_PATH, { method: "POST", headers })),
      purge.fetch(new Request("http://localhost/api/capture-purge", { headers })),
    ]);
    expect(rejected.map((response) => response.status)).toEqual([404, 404]);
    expect(await Promise.all(rejected.map((response) => response.text()))).toEqual(["", ""]);
  } finally {
    vi.unstubAllEnvs();
  }
});
