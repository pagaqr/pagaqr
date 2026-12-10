import { execFileSync } from "node:child_process";
import { PagaqrStartupError } from "pagaqr/app";
import { describe, expect, test, vi } from "vitest";
import { parsePaymentConfig, PEY_OFFICIAL_BASE_URL, type PaymentConfig } from "../../src/pagaqr/config";
import { createPaymentsLoader, unavailableResponse } from "../../src/pagaqr/loader";

/** A complete test environment; every secret is a trap value that must never appear anywhere else. */
const VALID = {
  DATABASE_URL: "postgres://pagaqr:trap-db-password@127.0.0.1:55432/pagaqr_test",
  PAGAQR_ENVIRONMENT: "test",
  PEY_BASE_URL: "http://127.0.0.1:3001",
  PEY_API_KEY: "trap-pey-api-key-0123456789",
  PEY_API_KEY_ID: "01ARZ3NDEKTSV4RRFFQ69G5FAW",
  PEY_BANK_ACCOUNT_ID: "01ARZ3NDEKTSV4RRFFQ69G5FAX",
  PEY_APPROVED_CLABE: "000000000000000000",
  PEY_WEBHOOK_SECRETS: "whsec_UVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVE=",
  PAGAQR_PHONE_KEY_SECRET: "trap-phone-key-secret-0123456789ab",
  PAGAQR_STORE_ORIGIN: "http://localhost:3000",
  PAGAQR_MERCHANT_NAME: "Café Origen S.A. de C.V.",
  CRON_SECRET: "trap-cron-secret-0123456789abcdef",
} as const;

const problemsOf = (env: Record<string, string | undefined>) => {
  const result = parsePaymentConfig(env);
  return result.ok ? [] : result.problems;
};

// Acceptance: one composition per instance, and nothing half started.
test("composes the payments once and refuses to serve them half configured", async () => {
  const start = vi.fn(async (config: PaymentConfig) => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { merchantName: config.merchantName };
  });
  const loader = createPaymentsLoader({ env: () => VALID, start });
  const all = await Promise.all(Array.from({ length: 100 }, () => loader.get()));
  expect(start).toHaveBeenCalledTimes(1);
  expect(new Set(all).size).toBe(1);

  const lines: string[] = [];
  const broken = createPaymentsLoader({
    env: () => ({ ...VALID, PEY_API_KEY: undefined }),
    start,
    log: (l) => lines.push(l),
  });
  const response = await broken.get().then(
    () => undefined,
    (cause: unknown) => unavailableResponse(cause, (l) => lines.push(l)),
  );
  expect(response?.status).toBe(503);
  expect(await response?.json()).toEqual({ error: "unavailable" });
  expect(lines.join("\n")).toContain("PEY_API_KEY: missing");
});

describe("the payment configuration", () => {
  test("accepts a complete test environment", () => {
    const result = parsePaymentConfig(VALID);
    expect(result).toMatchObject({
      ok: true,
      config: {
        environment: "test",
        webhookSecrets: [VALID.PEY_WEBHOOK_SECRETS],
        merchantName: VALID.PAGAQR_MERCHANT_NAME,
        storeOrigin: VALID.PAGAQR_STORE_ORIGIN,
      },
    });
  });

  test.each(Object.keys(VALID))("names %s when it is missing, without its value", (name) => {
    const problems = problemsOf({ ...VALID, [name]: undefined });
    expect(problems).toEqual([`${name}: missing`]);
    expect(problems.join()).not.toContain(VALID[name as keyof typeof VALID]);
  });

  test.each([
    ["DATABASE_URL", "mysql://u:p@host/db"],
    ["DATABASE_URL", "not a url"],
    ["PAGAQR_ENVIRONMENT", "staging"],
    ["PEY_BASE_URL", "ftp://pey.example"],
    ["PEY_API_KEY", "   "],
    ["PEY_APPROVED_CLABE", "00000000000000000"],
    ["PEY_APPROVED_CLABE", "0000000000000000000"],
    ["PEY_WEBHOOK_SECRETS", "secret_without_prefix"],
    ["PEY_WEBHOOK_SECRETS", " , "],
    ["PAGAQR_PHONE_KEY_SECRET", "a".repeat(31)],
    ["PAGAQR_STORE_ORIGIN", "http://localhost:3000/"],
    ["PAGAQR_STORE_ORIGIN", "http://localhost:3000/tienda"],
    ["PAGAQR_MERCHANT_NAME", "   "],
    ["CRON_SECRET", "c".repeat(31)],
  ])("names %s when it holds %j, without its value", (name, value) => {
    const problems = problemsOf({ ...VALID, [name]: value });
    expect(problems).toEqual([`${name}: invalid`]);
    if (value.trim().length > 3) expect(problems.join()).not.toContain(value);
  });

  test("accepts the shortest secrets and several notice secrets", () => {
    const result = parsePaymentConfig({
      ...VALID,
      PAGAQR_PHONE_KEY_SECRET: "a".repeat(32),
      CRON_SECRET: "c".repeat(32),
      PEY_WEBHOOK_SECRETS: `${VALID.PEY_WEBHOOK_SECRETS}, whsec_c2Vjb25kc2Vjb25kc2Vjb25kc2Vjb25k`,
    });
    expect(result.ok && result.config.webhookSecrets).toHaveLength(2);
  });

  test("never lets production talk to anything but the official pey URL over HTTPS", () => {
    const production = {
      ...VALID,
      PAGAQR_ENVIRONMENT: "production",
      DATABASE_URL: "postgres://app:fixture@db.example.invalid/orders?sslmode=verify-full",
      PAGAQR_STORE_ORIGIN: "https://demo.example.mx",
      PAGAQR_DELIVERY_TERMS: "Entrega en persona el mismo día.",
    };
    expect(problemsOf(production)).toEqual(["PEY_BASE_URL: invalid"]);
    expect(problemsOf({ ...production, PEY_BASE_URL: PEY_OFFICIAL_BASE_URL })).toEqual([]);
    expect(
      problemsOf({
        ...production,
        PEY_BASE_URL: PEY_OFFICIAL_BASE_URL,
        PAGAQR_STORE_ORIGIN: "http://demo.example.mx",
      }),
    ).toEqual(["PAGAQR_STORE_ORIGIN: invalid"]);
    const official = { ...production, PEY_BASE_URL: PEY_OFFICIAL_BASE_URL };
    expect(problemsOf({ ...official, PAGAQR_DELIVERY_TERMS: undefined })).toEqual([
      "PAGAQR_DELIVERY_TERMS: missing",
    ]);
    expect(problemsOf({ ...official, PAGAQR_DELIVERY_TERMS: "a".repeat(501) })).toEqual([
      "PAGAQR_DELIVERY_TERMS: invalid",
    ]);
  });
});

describe("the payments startup", () => {
  test("retries a failed startup, spaced by five seconds", async () => {
    let now = 0;
    let fail = true;
    const start = vi.fn(() => (fail ? Promise.reject(new Error("database down")) : Promise.resolve("ready")));
    const loader = createPaymentsLoader({ env: () => VALID, start, now: () => now, log: () => undefined });
    await expect(loader.get()).rejects.toThrow();
    now = 4_999;
    await expect(loader.get()).rejects.toThrow();
    expect(start).toHaveBeenCalledTimes(1);
    fail = false;
    now = 5_000;
    await expect(loader.get()).resolves.toBe("ready");
    expect(start).toHaveBeenCalledTimes(2);
  });

  test("keeps the startup codes and never the configuration values", async () => {
    const lines: string[] = [];
    const failure = new PagaqrStartupError([{ code: "gateway_credential_mismatch" }] as never);
    const loader = createPaymentsLoader({
      env: () => VALID,
      start: () => Promise.reject(failure),
      log: (l) => lines.push(l),
    });
    const response = await loader.get().then(
      () => undefined,
      (cause: unknown) => unavailableResponse(cause, (l) => lines.push(l)),
    );
    expect(response?.headers.get("Cache-Control")).toBe("private, no-store");
    const logged = lines.join("\n");
    expect(logged).toContain("gateway_credential_mismatch");
    for (const value of Object.values(VALID)) if (value.length > 12) expect(logged).not.toContain(value);
  });
});

test("reports any other startup failure by kind only, whatever codes it claims", async () => {
  const lines: string[] = [];
  const foreign = Object.assign(new Error("database said no"), { codes: ["canary-secret-value"] });
  const loader = createPaymentsLoader({
    env: () => VALID,
    start: () => Promise.reject(foreign),
    log: (l) => lines.push(l),
  });
  await expect(loader.get()).rejects.toThrow();
  expect(lines.join("\n")).toContain("startup_failed");
  expect(lines.join("\n")).not.toContain("canary-secret-value");
});

test("requires certificate-verifying Postgres for a deployed demo even with a test pey account", () => {
  const base = "postgres://app:fixture@db.example.invalid/orders";
  for (const suffix of [
    "",
    "?sslmode=require",
    "?sslmode=verify-full&sslmode=disable",
    "?sslmode=verify-full&host=other.invalid",
  ]) {
    expect(problemsOf({ ...VALID, VERCEL_ENV: "production", DATABASE_URL: base + suffix })).toContain(
      "DATABASE_URL: invalid",
    );
  }
  const verified = { ...VALID, VERCEL_ENV: "production", DATABASE_URL: base + "?sslmode=verify-full" };
  expect(parsePaymentConfig(verified)).toMatchObject({ ok: true });
  expect(problemsOf({ ...verified, NODE_TLS_REJECT_UNAUTHORIZED: "0" })).toContain("DATABASE_URL: invalid");
});

test("bounds the notice even before payment composition finishes", async () => {
  const { createPaymentHandlers } = await import("../../src/pagaqr/handlers");
  const controller = new AbortController();
  const loading = Promise.withResolvers<never>();
  const handlers = createPaymentHandlers(
    { get: () => loading.promise },
    { deadline: () => controller.signal },
  );
  const response = handlers.notice(
    new Request("https://store.example.test/api/pagaqr/webhooks/pey", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    }),
  );
  controller.abort();
  try {
    const status = await Promise.race([
      response.then((value) => value.status),
      new Promise((done) => setTimeout(done, 20, "still waiting")),
    ]);
    expect(status).toBe(503);
  } finally {
    loading.reject(new Error("test completion"));
    await response;
  }
});

test("loads the storefront payment config in native Node", () => {
  expect(() =>
    execFileSync(
      process.execPath,
      [
        "--conditions=react-server",
        "--input-type=module",
        "--eval",
        'await import("./apps/demo/src/pagaqr/config.ts")',
      ],
      { cwd: new URL("../../../../", import.meta.url), stdio: "ignore" },
    ),
  ).not.toThrow();
});
