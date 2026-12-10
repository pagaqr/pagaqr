import { expect, test, vi } from "vitest";
import { databaseStep } from "../../src/setup/database.js";
import { storeSecretsStep } from "../../src/setup/store-secrets.js";
import type { EnvValue, SetupContext } from "../../src/setup/step.js";
import { verifyStep } from "../../src/setup/verify.js";
import type { VerifyDeployment } from "../../src/setup/verify.js";

function context(environment: SetupContext["environment"] = "test") {
  const env = new Map<string, EnvValue>();
  const memory = new Map<string, string>();
  const facts = new Map<string, string>();
  const save = vi.fn((values: ReadonlyMap<string, string>) => {
    for (const [key, value] of values) memory.set(key, value);
  });
  const databaseUrl = "postgres://owner:fixture-" + "password@database.example/shop?sslmode=verify-full";
  const ask = vi.fn((prompt: string) =>
    Promise.resolve(prompt.startsWith("Versión") ? "aviso-1" : "Dato público"),
  );
  const ctx: SetupContext = {
    projectDir: ".",
    environment,
    fetch: vi.fn<typeof fetch>(),
    signal: new AbortController().signal,
    secret: vi.fn(() => Promise.resolve(databaseUrl)),
    provide: (name, value) => {
      env.set(name, value);
    },
    provided: () => env,
    remember: (key, value) => void facts.set(key, value),
    recall: (key) => facts.get(key),
    ask,
  };
  return { ctx, env, memory, facts, file: { read: () => memory, save }, databaseUrl, ask };
}

test("prepares a separate database role once and provides only the private app URL", async () => {
  const { ctx, file, databaseUrl, env } = context();
  const prepare = vi.fn(() => Promise.resolve());
  const ready = vi.fn(() => Promise.resolve(prepare.mock.calls.length > 0));
  const step = databaseStep({ ready, prepare }, file);
  expect(await step.inspect(ctx)).toMatchObject({ kind: "pending" });
  expect(prepare).not.toHaveBeenCalled();
  expect(file.save).not.toHaveBeenCalled();
  expect(await step.apply(ctx)).toMatchObject({ kind: "done" });
  const first = env.get("DATABASE_URL");
  expect(first?.sensitive).toBe(true);
  expect(first?.value).toMatch(/^postgres:\/\/pagaqr_app_[0-9a-f]{20}:/);
  expect(first?.value).not.toContain(new URL(databaseUrl).password);
  expect(prepare).toHaveBeenCalledExactlyOnceWith(databaseUrl, first?.value);
  expect(await step.inspect(ctx)).toMatchObject({ kind: "done" });
  expect(await step.apply(ctx)).toMatchObject({ kind: "done" });
  expect(env.get("DATABASE_URL")).toEqual(first);
  expect(prepare).toHaveBeenCalledTimes(1);
});

test("blocks database errors without displaying the provider response", async () => {
  const { ctx, file, databaseUrl, env } = context();
  const step = databaseStep(
    {
      prepare: vi.fn(() => Promise.reject(new Error(databaseUrl))),
      ready: () => Promise.resolve(false),
    },
    file,
  );
  const result = await step.apply(ctx);
  expect(result.kind).toBe("blocked");
  expect(JSON.stringify(result)).not.toContain(databaseUrl);
  expect(env.has("DATABASE_URL")).toBe(false);
});

test("generates and reuses the store's private keys while publishing public configuration", async () => {
  const { ctx, file, env } = context();
  const step = storeSecretsStep(file);
  expect(await step.inspect(ctx)).toMatchObject({ kind: "pending" });
  expect(file.save).not.toHaveBeenCalled();
  expect(await step.apply(ctx)).toMatchObject({ kind: "done" });
  const first = new Map(env);
  expect(first.get("PAGAQR_PHONE_KEY_SECRET")).toMatchObject({ sensitive: true });
  expect(first.get("PAGAQR_PHONE_KEY_SECRET")?.value).toMatch(/^[0-9a-f]{64}$/);
  expect(first.get("CRON_SECRET")?.value).not.toBe(first.get("PAGAQR_PHONE_KEY_SECRET")?.value);
  expect(first.get("PAGAQR_PRIVACY_NOTICE_VERSION")).toEqual({ value: "aviso-1", sensitive: false });
  expect(await step.inspect(ctx)).toMatchObject({ kind: "done" });
  expect(env).toEqual(first);
  expect(file.save).toHaveBeenCalledTimes(1);
});

test("asks for the delivery terms the buyer accepts and refuses a text the store would not show", async () => {
  const { ctx, file, env, ask } = context("production");
  const step = storeSecretsStep(file);
  ask.mockImplementation((prompt) =>
    Promise.resolve(
      prompt.startsWith("Versión")
        ? "aviso-1"
        : prompt.startsWith("Cómo y cuándo")
          ? "a".repeat(501)
          : "Dato",
    ),
  );
  expect(await step.apply(ctx)).toMatchObject({ kind: "blocked" });
  expect(file.save).not.toHaveBeenCalled();
  ask.mockImplementation((prompt) =>
    Promise.resolve(
      prompt.startsWith("Versión") ? "aviso-1" : prompt.startsWith("Cómo y cuándo") ? "En persona." : "Dato",
    ),
  );
  expect(await step.apply(ctx)).toMatchObject({ kind: "done" });
  expect(env.get("PAGAQR_DELIVERY_TERMS")).toEqual({ value: "En persona.", sensitive: false });
});

test("reuses deployment verification after confirmation and offers a test charge only in test mode", async () => {
  const packages = ["pagaqr", "@pagaqr/postgres", "@pagaqr/checkout-react", "@pagaqr/check"] as const;
  const diagnose = () => () => ({
    project: "found" as const,
    packages: packages.map((name) => ({ name, declaredIn: ["dependencies" as const], installed: "present" })),
  });
  for (const mode of ["test", "production"] as const) {
    const { ctx, ask, facts } = context(mode);
    ctx.provide("PAGAQR_STORE_ORIGIN", { value: "https://store.example", sensitive: false });
    const check = vi.fn(() => Promise.resolve({ passed: true, results: [{ name: "health", ok: true }] }));
    const step = verifyStep(check, diagnose);
    expect(await step.inspect(ctx)).toMatchObject({ kind: "pending" });
    expect(check).not.toHaveBeenCalled();
    expect(await step.apply(ctx)).toMatchObject({ kind: "done" });
    expect(check).toHaveBeenCalledWith(
      "https://store.example",
      expect.objectContaining({ fetcher: ctx.fetch, signal: ctx.signal }),
    );
    expect(ask).toHaveBeenCalledTimes(mode === "test" ? 1 : 0);
    expect(await step.inspect(ctx)).toMatchObject({ kind: "done" });
    expect(await step.apply(ctx)).toMatchObject({ kind: "done" });
    expect(check).toHaveBeenCalledTimes(1);
    facts.set("vercel.redeployId", "dpl_new");
    expect(await step.inspect(ctx)).toMatchObject({ kind: "pending" });
    expect(await step.apply(ctx)).toMatchObject({ kind: "done" });
    expect(check).toHaveBeenCalledTimes(2);
  }
});

test("uses the existing 17 deployment checks with a fake fetch and the one-cent product", async () => {
  const entry = new URL("../../../../apps/demo/dev/verificar-despliegue.mjs", import.meta.url);
  const { verifyDeployment } = (await import(entry.href)) as { verifyDeployment: VerifyDeployment };
  const store = "https://store.example";
  const cookie = "buyer=synthetic-session";
  const headers = {
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "same-origin",
    "strict-transport-security": "max-age=31536000",
  };
  let orders = 0;
  let checkoutUnavailable = false;
  let truncateReceipt = false;
  let supportsReplay = true;
  const syntheticSessions = new Set([cookie]);
  const keyedOrders = new Map<string, string>();
  const fake = vi.fn<typeof fetch>((input, init) => {
    const path = new URL(input instanceof Request ? input.url : input).pathname;
    const requestHeaders = new Headers(init?.headers);
    const own = syntheticSessions.has(requestHeaders.get("cookie") ?? "");
    if (path === "/api/health") {
      return Promise.resolve(
        Response.json(
          { status: "ok" },
          {
            headers: supportsReplay ? { ...headers, "pagaqr-order-idempotency": "buyer-key-v1" } : headers,
          },
        ),
      );
    }
    if (path === "/" || path === "/carrito") {
      const nonce = "fixture-" + (path === "/" ? "home" : "cart");
      return Promise.resolve(
        new Response('<script nonce="' + nonce + '"></script>', {
          headers: { ...headers, "content-security-policy": "script-src 'nonce-" + nonce + "'" },
        }),
      );
    }
    if (path === "/api/store/orders") {
      if (requestHeaders.get("origin") !== store) return Promise.resolve(new Response(null, { status: 403 }));
      expect(init?.body).toContain('"productId":"prueba-de-cobro"');
      expect(init?.body).toContain('"totalCentavos":1');
      const key = requestHeaders.get("idempotency-key");
      const session = requestHeaders.get("cookie") ?? cookie;
      syntheticSessions.add(session);
      const lookup = key ? JSON.stringify([key, session]) : undefined;
      const old = lookup && keyedOrders.get(lookup);
      const id = old || "example-order-" + String(++orders);
      if (lookup) keyedOrders.set(lookup, id);
      const receiptHeaders = { "set-cookie": session + "; HttpOnly; SameSite=Lax; Secure" };
      if (truncateReceipt)
        return Promise.resolve(new Response('{"id":', { status: 201, headers: receiptHeaders }));
      return Promise.resolve(Response.json({ id }, { status: 201, headers: receiptHeaders }));
    }
    if (path.startsWith("/pedido/") && own)
      return Promise.resolve(
        new Response(checkoutUnavailable ? "<main></main>" : '<main class="pagaqr-checkout"></main>'),
      );
    if (path.endsWith("/status") && own)
      return Promise.resolve(Response.json({ state: "pending" }, { headers }));
    if (path === "/api/pagaqr/webhooks/pey" || path === "/api/pagaqr/cron")
      return Promise.resolve(new Response(null, { status: 401 }));
    if (path === "/api/pagaqr/charge")
      return Promise.resolve(new Response(null, { status: 405, headers: { ...headers, allow: "POST" } }));
    return Promise.resolve(new Response("no encontrado", { status: 404, headers }));
  });
  const result = await verifyDeployment(store, {
    fetcher: fake,
    signal: new AbortController().signal,
    product: { id: "prueba-de-cobro", cents: 1 },
  });
  expect(result.passed).toBe(true);
  expect(result.results).toHaveLength(17);
  expect(
    fake.mock.calls.every(([target]) =>
      (target instanceof Request ? target.url : target instanceof URL ? target.href : target).startsWith(
        store + "/",
      ),
    ),
  ).toBe(true);

  const { ctx, file, memory, facts } = context();
  ctx.provide("PAGAQR_STORE_ORIGIN", { value: store, sensitive: false });
  const installation = { ...ctx, fetch: fake };
  const before = orders;
  checkoutUnavailable = true;
  expect(await verifyStep(verifyDeployment, undefined, file).apply(installation)).toMatchObject({
    kind: "blocked",
  });
  const retryCookie = [...syntheticSessions].at(-1) ?? cookie;
  expect([...memory.values()].join(" ")).toContain(retryCookie);
  expect([...facts.values()].join(" ")).not.toContain(retryCookie);
  checkoutUnavailable = false;
  expect(await verifyStep(verifyDeployment, undefined, file).apply(installation)).toMatchObject({
    kind: "done",
  });
  expect(orders - before).toBe(1);
  expect([...memory.values(), ...facts.values()].join(" ")).not.toContain(retryCookie);

  facts.set("vercel.redeployId", "dpl_lost_receipt");
  const beforeTruncated = orders;
  truncateReceipt = true;
  await expect(verifyStep(verifyDeployment, undefined, file).apply(installation)).rejects.toThrow(
    SyntaxError,
  );
  truncateReceipt = false;
  expect(await verifyStep(verifyDeployment, undefined, file).apply(installation)).toMatchObject({
    kind: "done",
  });
  expect(orders - beforeTruncated).toBe(1);
  const attempt = JSON.parse([...keyedOrders.keys()].at(-1) ?? "[]") as string[];
  expect(attempt).toHaveLength(2);
  for (const value of attempt) expect([...memory.values(), ...facts.values()].join(" ")).not.toContain(value);

  facts.set("vercel.redeployId", "dpl_legacy_store");
  const beforeLegacy = orders;
  supportsReplay = false;
  expect(await verifyStep(verifyDeployment, undefined, file).apply(installation)).toMatchObject({
    kind: "blocked",
  });
  expect(orders).toBe(beforeLegacy);
});
