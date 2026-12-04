import { startPeyMock, type PeyMock } from "@pagaqr/check/pey-mock";
import { expect, test, vi } from "vitest";
import * as sdk from "../../src/index.js";
import { createPagaqr } from "../../src/entry/app.js";
import { createPeyGateway } from "../../src/adapters/pey/index.js";

const APPROVED = "002180000118359710";
const DIFFERENT = "012345678901234568";
const TEST_CLABE = "646180000000000012";
const API_KEY = "fixture-api-key-startup";
const CURRENT = "whsec_" + Buffer.alloc(24, 21).toString("base64");
const PREVIOUS = "whsec_" + Buffer.alloc(24, 22).toString("base64");
const TEST_SECRET = "whsec_" + Buffer.alloc(24, 23).toString("base64");

const profile: sdk.GatewayProfile = {
  officialBaseUrl: "https://api.gateway.example",
  payableTypeByChannel: { qr: "CODI_QR", push: "CODI_PUSH" },
  testClabes: [TEST_CLABE],
  testWebhookSecrets: [TEST_SECRET],
};

const production = {
  environment: "production",
  gatewayBaseUrl: profile.officialBaseUrl,
  bankAccountId: "approved-account",
  clabe: APPROVED,
  approvedClabe: APPROVED,
  webhookSecrets: [CURRENT, PREVIOUS],
  pushExpirationSeconds: 360,
  qrExpirationSeconds: 600,
} as const;

function input(options: Partial<sdk.StartupValidationInput> = {}): sdk.StartupValidationInput {
  return {
    config: production,
    profile,
    apiKey: API_KEY,
    env: {},
    runtime: { nodeVersion: "26.14.0" },
    getBankAccount: () => Promise.resolve({ active: true, clabe: APPROVED }),
    ...options,
  };
}

function validate(options: Partial<sdk.StartupValidationInput> = {}) {
  expect(typeof sdk.validateStartup).toBe("function");
  return sdk.validateStartup(input(options));
}

/** Wires the store and the gateway to the configured account, unless a test points one elsewhere. */
function construct(
  options: sdk.StartupValidationInput,
  accounts: {
    readonly gateway?: string;
    readonly store?: string;
    readonly baseUrl?: string;
    readonly startupKey?: string;
  } = {},
) {
  const configured = options.config["bankAccountId"];
  const configuredUrl = options.config["gatewayBaseUrl"];
  const account = typeof configured === "string" ? configured : "fixture-only";
  const gateway = createPeyGateway({
    baseUrl: accounts.baseUrl ?? (typeof configuredUrl === "string" ? configuredUrl : "http://127.0.0.1:1"),
    apiKey: options.apiKey,
    bankAccountId: accounts.gateway ?? account,
  });
  const persistence = new Proxy({} as sdk.PersistencePort, {
    get() {
      throw new Error("Startup must not call persistence");
    },
  });
  return Promise.resolve().then(() =>
    createPagaqr({
      config: options.config as unknown as sdk.PagaqrConfig,
      startup: { profile: options.profile, apiKey: accounts.startupKey ?? options.apiKey },
      verifyNotice: () => ({ ok: false, status: 401 }),
      gateway: { ...gateway, getBankAccount: options.getBankAccount },
      persistence,
      orders: { getOrderSnapshot: () => Promise.reject(new Error("Startup must not read orders")) },
      store: { bankAccountId: accounts.store ?? account, apiKeyId: "fixture-key-id" },
      clock: sdk.systemClock,
      logger: sdk.createSafeLogger(() => undefined),
      phoneKeySecret: "X".repeat(32),
    }),
  );
}

async function withMock(check: (mock: PeyMock, options: sdk.StartupValidationInput) => Promise<void>) {
  const mock = await startPeyMock();
  try {
    const gateway = createPeyGateway({
      baseUrl: mock.baseUrl,
      apiKey: mock.apiKey,
      bankAccountId: mock.bankAccountId,
    });
    const config = {
      ...production,
      environment: "test",
      gatewayBaseUrl: mock.baseUrl,
      bankAccountId: mock.bankAccountId,
      webhookSecrets: [mock.webhookSecret],
    };
    await check(
      mock,
      input({ config, apiKey: mock.apiKey, getBankAccount: (id) => gateway.getBankAccount(id) }),
    );
  } finally {
    await mock.close();
  }
}

test("returns local and authenticated account violations at the startup boundary", async () => {
  const getBankAccount = vi.fn(input().getBankAccount);
  await expect(
    validate({
      config: { ...production, pushExpirationSeconds: 359 },
      env: { NEXT_PUBLIC_LOCALE: API_KEY },
      runtime: { edgeRuntime: "edge" },
      getBankAccount,
    }),
  ).resolves.toEqual([
    { code: "expiration_too_short" },
    { code: "public_secret" },
    { code: "unsupported_runtime" },
  ]);
  expect(getBankAccount).not.toHaveBeenCalled();
  await withMock(async (mock, options) => {
    mock.prepareAccount(mock.bankAccountId, { clabe: DIFFERENT, codiStatus: "PENDING" });
    await expect(validate(options)).resolves.toEqual([
      { code: "bank_account_inactive" },
      { code: "bank_account_clabe_mismatch" },
    ]);
    expect(mock.requests()).toEqual([{ method: "GET", path: "/bank-account/" + mock.bankAccountId }]);
  });
});

test("starts in test mode when the gateway answers an exact 404 for the account, and says so", async () => {
  await withMock(async (mock, options) => {
    mock.script("GET", "/bank-account/" + mock.bankAccountId, [
      { kind: "respond", status: 404 },
      { kind: "respond", status: 404 },
    ]);
    const warn = vi.fn();
    await expect(validate({ ...options, warn })).resolves.toEqual([]);
    expect(warn.mock.calls).toEqual([["bank_account_unverified"]]);

    const writes: sdk.SafeLogEntry[] = [];
    const loggedAt = new Date("2026-12-03T15:00:00Z");
    const gateway = createPeyGateway({
      baseUrl: mock.baseUrl,
      apiKey: mock.apiKey,
      bankAccountId: mock.bankAccountId,
    });
    await expect(
      createPagaqr({
        config: options.config as unknown as sdk.PagaqrConfig,
        startup: { profile: options.profile, apiKey: options.apiKey },
        verifyNotice: () => ({ ok: false, status: 401 }),
        gateway,
        persistence: {} as sdk.PersistencePort,
        orders: { getOrderSnapshot: () => Promise.reject(new Error("Startup must not read orders")) },
        store: { bankAccountId: mock.bankAccountId, apiKeyId: "fixture-key-id" },
        clock: sdk.systemClock,
        logger: sdk.createSafeLogger((entry) => writes.push(entry), { now: () => loggedAt }),
        phoneKeySecret: "X".repeat(32),
      }),
    ).resolves.toBeDefined();
    expect(writes).toEqual([
      {
        event: "bank_account_unverified",
        component: "startup",
        occurredAt: loggedAt.toISOString(),
        fields: {},
      },
    ]);
  });
});

test("refuses an exact 404 for the account in production", async () => {
  const warn = vi.fn();
  await expect(validate({ getBankAccount: () => Promise.resolve("not_found"), warn })).resolves.toEqual([
    { code: "bank_account_unavailable" },
  ]);
  expect(warn).not.toHaveBeenCalled();
});

test("refuses a 5xx or a timeout for the account in test mode", async () => {
  await withMock(async (mock, options) => {
    const warn = vi.fn();
    mock.script("GET", "/bank-account/" + mock.bankAccountId, [{ kind: "respond", status: 503 }]);
    await expect(validate({ ...options, warn })).resolves.toEqual([{ code: "bank_account_unavailable" }]);
    const timedOut = createPeyGateway({
      baseUrl: mock.baseUrl,
      apiKey: mock.apiKey,
      bankAccountId: mock.bankAccountId,
      fetch: () => Promise.reject(new DOMException("The operation timed out.", "TimeoutError")),
    });
    await expect(
      validate({ ...options, warn, getBankAccount: (id) => timedOut.getBankAccount(id) }),
    ).resolves.toEqual([{ code: "bank_account_unavailable" }]);
    expect(warn).not.toHaveBeenCalled();
  });
});

test("still refuses a readable account with another CLABE in test mode", async () => {
  await withMock(async (mock, options) => {
    const warn = vi.fn();
    mock.prepareAccount(mock.bankAccountId, { clabe: DIFFERENT, codiStatus: "ACTIVE" });
    await expect(validate({ ...options, warn })).resolves.toEqual([{ code: "bank_account_clabe_mismatch" }]);
    expect(warn).not.toHaveBeenCalled();
  });
});

const configCases = {
  unknown_key: { skipSignature: true },
  invalid_environment: { environment: "preview" },
  no_webhook_secret: { webhookSecrets: [] },
  invalid_webhook_secret: { webhookSecrets: ["malformed"] },
  test_secret_in_production: { webhookSecrets: [CURRENT, TEST_SECRET] },
  unofficial_gateway_url: { gatewayBaseUrl: "https://untrusted.example.test" },
  missing_bank_account: { bankAccountId: "" },
  invalid_clabe: { clabe: "002180000118359711" },
  clabe_not_approved: { clabe: DIFFERENT },
  test_clabe_in_production: { clabe: TEST_CLABE },
  expiration_too_short: { pushExpirationSeconds: 359 },
} satisfies Record<sdk.ConfigViolationCode, Record<string, unknown>>;

test.each(Object.entries(configCases))("preserves the config violation %s", async (code, change) => {
  const getBankAccount = vi.fn(input().getBankAccount);
  await expect(validate({ config: { ...production, ...change }, getBankAccount })).resolves.toEqual([
    { code },
  ]);
  expect(getBankAccount).not.toHaveBeenCalled();
});

test("reports all independent local violations before requesting the account", async () => {
  const getBankAccount = vi.fn(input().getBankAccount);
  await expect(
    validate({
      config: {
        ...production,
        [API_KEY]: true,
        bankAccountId: "",
        gatewayBaseUrl: "https://wrong.example.test",
        pushExpirationSeconds: 359,
        qrExpirationSeconds: 0,
      },
      env: { NEXT_PUBLIC_WRAPPED: `Bearer ${API_KEY}`, NEXT_PUBLIC_PEY_SECRET: undefined },
      runtime: { edgeRuntime: null, nodeVersion: "26.14.0" },
      getBankAccount,
    }),
  ).resolves.toEqual([
    { code: "unknown_key" },
    { code: "unofficial_gateway_url" },
    { code: "missing_bank_account" },
    { code: "expiration_too_short" },
    { code: "expiration_too_short" },
    { code: "public_secret" },
    { code: "public_secret" },
    { code: "unsupported_runtime" },
  ]);
  expect(getBankAccount).not.toHaveBeenCalled();
});

test("detects configured credentials even when wrapped in public values", async () => {
  const getBankAccount = vi.fn(input().getBankAccount);
  for (const exposed of [API_KEY, CURRENT, PREVIOUS, `Bearer ${API_KEY}`, `x=${PREVIOUS}`]) {
    await expect(validate({ env: { NEXT_PUBLIC_ARBITRARY: exposed }, getBankAccount })).resolves.toEqual([
      { code: "public_secret" },
    ]);
  }
  expect(getBankAccount).not.toHaveBeenCalled();
});

test("detects public provider key and secret variable names independently of their value", async () => {
  for (const name of [
    "NEXT_PUBLIC_PEY_API_KEY",
    "NEXT_PUBLIC_KEY_FOR_PEY",
    "NEXT_PUBLIC_PEY_WH_SECRET",
    "next_public_pey_key",
  ]) {
    await expect(validate({ env: { [name]: "placeholder" } })).resolves.toEqual([{ code: "public_secret" }]);
  }
});

test("allows private secrets and non-sensitive public variables", async () => {
  const getBankAccount = vi.fn(input().getBankAccount);
  await expect(
    validate({
      env: {
        PEY_KEY: API_KEY,
        PEY_WEBHOOK_SECRET: CURRENT,
        NEXT_PUBLIC_PEY_TITLE: "store",
        NEXT_PUBLIC_MAP_KEY: "public map",
        NEXT_PUBLIC_LABEL: undefined,
      },
      getBankAccount,
    }),
  ).resolves.toEqual([]);
  expect(getBankAccount).toHaveBeenCalledExactlyOnceWith(production.bankAccountId);
});

test("rejects Edge even when Node version metadata is present", async () => {
  const getBankAccount = vi.fn(input().getBankAccount);
  for (const runtime of [
    { edgeRuntime: "edge", nodeVersion: "26.14.0" },
    { edgeRuntime: "" },
    { nodeVersion: " " },
    {},
  ]) {
    await expect(validate({ runtime, getBankAccount })).resolves.toEqual([{ code: "unsupported_runtime" }]);
  }
  expect(getBankAccount).not.toHaveBeenCalled();
});

test("requires an explicit approved CLABE in test too", async () => {
  const getBankAccount = vi.fn(input().getBankAccount);
  for (const approvedClabe of [undefined, "not-a-clabe", 1800]) {
    await expect(
      validate({ config: { ...production, environment: "test", approvedClabe }, getBankAccount }),
    ).resolves.toEqual([{ code: "clabe_not_approved" }]);
  }
  expect(getBankAccount).not.toHaveBeenCalled();
});

test("aggregates a missing approval with other test configuration violations", async () => {
  const getBankAccount = vi.fn(input().getBankAccount);
  await expect(
    validate({
      config: { ...production, environment: "test", approvedClabe: undefined, pushExpirationSeconds: 359 },
      getBankAccount,
    }),
  ).resolves.toEqual([{ code: "expiration_too_short" }, { code: "clabe_not_approved" }]);
  expect(getBankAccount).not.toHaveBeenCalled();
});

test("reports the production approval violation only once", async () => {
  const getBankAccount = vi.fn(input().getBankAccount);
  await expect(
    validate({
      config: { ...production, approvedClabe: undefined, pushExpirationSeconds: 359 },
      getBankAccount,
    }),
  ).resolves.toEqual([{ code: "clabe_not_approved" }, { code: "expiration_too_short" }]);
  expect(getBankAccount).not.toHaveBeenCalled();
});

test("accepts an active approved account from the authenticated endpoint", async () => {
  await withMock(async (mock, options) => {
    mock.prepareAccount(mock.bankAccountId, { clabe: APPROVED, codiStatus: "ACTIVE" });
    await expect(validate(options)).resolves.toEqual([]);
    expect(mock.requests()).toEqual([{ method: "GET", path: "/bank-account/" + mock.bankAccountId }]);
  });
});

test("refuses an inactive account from the simulator", async () => {
  await withMock(async (mock, options) => {
    for (const codiStatus of ["PENDING", "PROCESSING", "ERROR"] as const) {
      mock.prepareAccount(mock.bankAccountId, { clabe: APPROVED, codiStatus });
      await expect(validate(options)).resolves.toEqual([{ code: "bank_account_inactive" }]);
    }
  });
});

test("refuses to start with an unexpected CLABE", async () => {
  await withMock(async (mock, options) => {
    mock.prepareAccount(mock.bankAccountId, { clabe: DIFFERENT, codiStatus: "ACTIVE" });
    await expect(construct(options)).rejects.toMatchObject({
      name: "PagaqrStartupError",
      codes: ["bank_account_clabe_mismatch"],
    });
    expect(mock.requests()).toEqual([{ method: "GET", path: "/bank-account/" + mock.bankAccountId }]);
  });
});

test("refuses to start when the gateway charges another account", async () => {
  // The CLABE was checked for the configured account; a charge to any other skips that check.
  await expect(construct(input(), { gateway: "another-account" })).rejects.toMatchObject({
    name: "PagaqrStartupError",
    codes: ["gateway_account_mismatch"],
  });
});

test("refuses to start when the startup key is not the gateway credential", async () => {
  // The key startup searches for in public variables must be the one the gateway really sends.
  for (const startupKey of ["another-api-key", ""]) {
    await expect(construct(input(), { startupKey })).rejects.toMatchObject({
      name: "PagaqrStartupError",
      codes: ["gateway_credential_mismatch"],
    });
  }
});

test("refuses to start when the store expects another account", async () => {
  await expect(construct(input(), { store: "another-account" })).rejects.toMatchObject({
    name: "PagaqrStartupError",
    codes: ["store_account_mismatch"],
  });
});

test("refuses a gateway URL different from the validated configuration", async () => {
  const getBankAccount = vi.fn(input().getBankAccount);
  const refusal = await construct(input({ getBankAccount }), { baseUrl: "http://127.0.0.1:1" }).then(
    () => undefined,
    (error: unknown) => error,
  );
  expect(refusal).toMatchObject({ name: "PagaqrStartupError", codes: ["gateway_url_mismatch"] });
  expect(getBankAccount).not.toHaveBeenCalled();
});

test("rejects local startup violations before contacting the gateway", async () => {
  const getBankAccount = vi.fn(input().getBankAccount);
  for (const [code, change] of Object.entries(configCases)) {
    await expect(
      construct(input({ config: { ...production, ...change }, getBankAccount })),
    ).rejects.toMatchObject({ name: "PagaqrStartupError", codes: [code] });
  }
  await expect(
    construct(
      input({
        config: { ...production, pushExpirationSeconds: 359, bankAccountId: "" },
        getBankAccount,
      }),
    ),
  ).rejects.toMatchObject({ codes: ["missing_bank_account", "expiration_too_short"] });
  expect(getBankAccount).not.toHaveBeenCalled();
});

test("rejects secrets exposed by the actual process environment", async () => {
  const getBankAccount = vi.fn(input().getBankAccount);
  try {
    for (const value of [API_KEY, CURRENT, PREVIOUS, `Bearer ${API_KEY}`]) {
      vi.stubEnv("NEXT_PUBLIC_WIDGET", value);
      await expect(construct(input({ getBankAccount }))).rejects.toMatchObject({
        codes: ["public_secret"],
        message: "Pagaqr startup refused: public_secret",
      });
    }
    vi.unstubAllEnvs();
    for (const key of ["NEXT_PUBLIC_PEY_CLIENT_KEY", "NEXT_PUBLIC_PEY_HOOK_SECRET"]) {
      vi.stubEnv(key, "placeholder");
      await expect(construct(input({ getBankAccount }))).rejects.toMatchObject({ codes: ["public_secret"] });
      vi.unstubAllEnvs();
    }
    expect(getBankAccount).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});

test("refuses to start in Edge even with a Node version", async () => {
  const getBankAccount = vi.fn(input().getBankAccount);
  vi.stubGlobal("EdgeRuntime", "edge");
  try {
    await expect(construct(input({ getBankAccount }))).rejects.toMatchObject({
      codes: ["unsupported_runtime"],
    });
    expect(getBankAccount).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

test("refuses an inactive account through the factory", async () => {
  await withMock(async (mock, options) => {
    mock.prepareAccount(mock.bankAccountId, { clabe: APPROVED, codiStatus: "PENDING" });
    await expect(construct(options)).rejects.toMatchObject({ codes: ["bank_account_inactive"] });
    expect(mock.requests()).toEqual([{ method: "GET", path: "/bank-account/" + mock.bankAccountId }]);
  });
});

test("reports account failures through codes without disclosing their cause", async () => {
  for (const getBankAccount of [() => Promise.resolve(undefined), () => Promise.reject(new Error(API_KEY))]) {
    await expect(construct(input({ getBankAccount }))).rejects.toMatchObject({
      codes: ["bank_account_unavailable"],
      message: "Pagaqr startup refused: bank_account_unavailable",
    });
  }
});

test("publishes no SDK port until the authenticated account check completes", async () => {
  const account = Promise.withResolvers<{ clabe: string; active: boolean }>();
  const getBankAccount = vi.fn(() => account.promise);
  let published = false;
  const creating = construct(input({ getBankAccount })).then((port) => {
    published = true;
    return port;
  });
  try {
    await Promise.resolve();
    expect(getBankAccount).toHaveBeenCalledExactlyOnceWith(production.bankAccountId);
    expect(published).toBe(false);
  } finally {
    account.resolve({ clabe: APPROVED, active: true });
  }
  expect(await creating).toHaveProperty("startCharge", expect.any(Function));
});

test("reports both account violations when the simulator returns them together", async () => {
  await withMock(async (mock, options) => {
    mock.prepareAccount(mock.bankAccountId, { clabe: DIFFERENT, codiStatus: "PENDING" });
    await expect(validate(options)).resolves.toEqual([
      { code: "bank_account_inactive" },
      { code: "bank_account_clabe_mismatch" },
    ]);
  });
});

test("reports an unavailable account without exposing the response or exception", async () => {
  await withMock(async (mock, options) => {
    const path = "/bank-account/" + mock.bankAccountId;
    mock.script("GET", path, [
      { kind: "respond", status: 401 },
      { kind: "respond", status: 500 },
      { kind: "raw-response", status: 200, body: JSON.stringify({ codiStatus: "ACTIVE", raw: API_KEY }) },
    ]);
    for (let call = 0; call < 3; call++) {
      await expect(validate(options)).resolves.toEqual([{ code: "bank_account_unavailable" }]);
    }
  });
  await expect(
    validate({
      getBankAccount: () => Promise.reject(new Error(API_KEY)),
    }),
  ).resolves.toEqual([{ code: "bank_account_unavailable" }]);
});

test("rejects documented test identities in production without store-provided lists", async () => {
  const officialBaseUrl = "https://api.pey.mx";
  const plain = { ...profile, officialBaseUrl, testClabes: [], testWebhookSecrets: [] };
  const testClabe = "012180015826225713";
  const syntheticSecret = "whsec_" + Buffer.alloc(32, 81).toString("base64");
  const getAccount = vi.fn(input().getBankAccount);
  const baseInput = { profile: plain, getBankAccount: getAccount };
  await expect(
    construct(
      input({
        ...baseInput,
        config: {
          ...production,
          gatewayBaseUrl: officialBaseUrl,
          clabe: testClabe,
          approvedClabe: testClabe,
        },
      }),
    ),
  ).rejects.toMatchObject({ codes: expect.arrayContaining(["test_clabe_in_production"]) });
  await expect(
    construct(
      input({
        ...baseInput,
        config: { ...production, gatewayBaseUrl: officialBaseUrl, webhookSecrets: [syntheticSecret] },
      }),
    ),
  ).rejects.toMatchObject({ codes: expect.arrayContaining(["test_secret_in_production"]) });
  expect(getAccount).not.toHaveBeenCalled();
  await expect(
    construct(
      input({
        ...baseInput,
        config: {
          ...production,
          environment: "test",
          gatewayBaseUrl: officialBaseUrl,
          webhookSecrets: [syntheticSecret],
        },
      }),
    ),
  ).resolves.toBeDefined();
});

test("blocks alternate encodings of the same synthetic signing key", async () => {
  const officialBaseUrl = "https://api.pey.mx";
  const plain = { ...profile, officialBaseUrl, testClabes: [], testWebhookSecrets: [] };
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const canonical = Buffer.alloc(32, 81).toString("base64");
  const lastData = alphabet.indexOf(canonical.at(-2) ?? "");
  const variant = canonical.slice(0, -2) + alphabet[lastData ^ 1] + "=";
  expect(Buffer.from(variant, "base64")).toEqual(Buffer.from(canonical, "base64"));
  await expect(
    construct(
      input({
        profile: plain,
        config: { ...production, gatewayBaseUrl: officialBaseUrl, webhookSecrets: ["whsec_" + variant] },
      }),
    ),
  ).rejects.toMatchObject({ codes: expect.arrayContaining(["test_secret_in_production"]) });
});

test("starts in test with the documented pey test CLABE", async () => {
  const testClabe = "012180015826225713";
  const officialBaseUrl = "https://api.pey.mx";
  const getBankAccount = vi.fn(() => Promise.resolve({ active: true, clabe: testClabe }));
  await expect(
    construct(
      input({
        profile: { ...profile, officialBaseUrl, testClabes: [], testWebhookSecrets: [] },
        getBankAccount,
        config: {
          ...production,
          environment: "test",
          gatewayBaseUrl: officialBaseUrl,
          clabe: testClabe,
          approvedClabe: testClabe,
        },
      }),
    ),
  ).resolves.toBeDefined();
  expect(getBankAccount).toHaveBeenCalledOnce();
});

test("refuses the documented pey test CLABE before calling the account in production", async () => {
  const testClabe = "012180015826225713";
  const officialBaseUrl = "https://api.pey.mx";
  const getBankAccount = vi.fn(() => Promise.resolve({ active: true, clabe: testClabe }));
  await expect(
    construct(
      input({
        profile: { ...profile, officialBaseUrl, testClabes: [], testWebhookSecrets: [] },
        getBankAccount,
        config: {
          ...production,
          gatewayBaseUrl: officialBaseUrl,
          clabe: testClabe,
          approvedClabe: testClabe,
        },
      }),
    ),
  ).rejects.toMatchObject({ codes: ["test_clabe_in_production"] });
  expect(getBankAccount).not.toHaveBeenCalled();
});

test("keeps a redirected account reply outside the test-only 404 exception", async () => {
  const account = "fixture-account";
  const baseUrl = "https://provider.example.test";
  const redirected = new Response(null, { status: 404 });
  Object.defineProperty(redirected, "redirected", { value: true });
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(redirected);
  const gateway = createPeyGateway({ baseUrl, bankAccountId: account, apiKey: API_KEY, fetch: fetcher });
  const warn = vi.fn();
  await expect(
    validate({
      config: { ...production, environment: "test", gatewayBaseUrl: baseUrl, bankAccountId: account },
      gateway,
      warn,
      getBankAccount: gateway.getBankAccount,
    }),
  ).resolves.toEqual([{ code: "bank_account_unavailable" }]);
  expect(warn).not.toHaveBeenCalled();
  expect(fetcher).toHaveBeenCalledOnce();
});
