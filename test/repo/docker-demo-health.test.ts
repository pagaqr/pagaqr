import { randomBytes, randomInt } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { expect, inject, test } from "vitest";
import { docker, dockerResult } from "../setup/docker-stack.js";

const PROFILES = ["--profile", "demo"];
const WITH_SIMULATOR = [...PROFILES, "--profile", "demo-sandbox"];

/** A demo stack of its own: a project, a loopback port and synthetic secrets nobody else uses. */
function demoStack(overrides: NodeJS.ProcessEnv = {}) {
  const images = inject("stackImages");
  const project = "pagaqr-demo-health-" + randomBytes(4).toString("hex");
  const port = randomInt(20_000, 40_000);
  const synthetic = (label: string) => `${label}-${randomBytes(16).toString("hex")}`;
  const env: NodeJS.ProcessEnv = {
    PAGAQR_STACK_PROJECT: project,
    PAGAQR_STACK_DEMO_IMAGE: images.demo,
    PAGAQR_STACK_DEMO_PREPARE_IMAGE: images.demoPrepare,
    PAGAQR_STACK_MOCK_IMAGE: images.mock,
    PAGAQR_STACK_DEMO_PORT: String(port),
    PAGAQR_STACK_DB_PASSWORD: synthetic("owner"),
    PAGAQR_STACK_APP_PASSWORD: synthetic("app"),
    PAGAQR_STACK_CONTROL_TOKEN: synthetic("control"),
    PAGAQR_STACK_PEY_API_KEY: synthetic("key"),
    PAGAQR_STACK_WEBHOOK_SECRET: "whsec_" + randomBytes(32).toString("base64"),
    PAGAQR_STACK_PHONE_KEY: synthetic("phone-key"),
    PAGAQR_STACK_CRON_SECRET: synthetic("cron"),
    ...overrides,
  };
  const prefix = ["compose", "--parallel", "1", "-p", project, "-f", "compose.yaml"];
  const url = `http://127.0.0.1:${String(port)}`;
  return {
    env,
    url,
    run: (...args: string[]) => docker([...prefix, ...args], env),
    attempt: (...args: string[]) => dockerResult([...prefix, ...args], env),
    sql: (query: string) =>
      docker(
        [
          ...prefix,
          "exec",
          "-T",
          "demo-db",
          "psql",
          "-U",
          "pagaqr_owner",
          "-d",
          "pagaqr_demo",
          "-Atqc",
          query,
        ],
        env,
      ),
    // A restart closes the kept-alive connection of an earlier request; a reset socket is retried, an answer is not.
    health: async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const status = await fetch(url + "/api/health", { signal: AbortSignal.timeout(7_000) }).then(
          (response) => response.status,
          () => 0,
        );
        if (status !== 0) return status;
        await delay(500);
      }
      return 0;
    },
    down: () => docker([...prefix, ...PROFILES, "--profile", "demo-sandbox", "down", "--volumes"], env),
  };
}

test("prepares the database as its owner and serves a healthy store with the narrow role across a restart", async () => {
  const stack = demoStack();
  try {
    stack.run(...WITH_SIMULATOR, "up", "-d", "--no-build", "--wait", "--wait-timeout", "120");
    expect(await stack.health()).toBe(200);
    expect(stack.run("ps", "-a", "--format", "{{.Service}} {{.ExitCode}}", "demo-prepare")).toBe(
      "demo-prepare 0",
    );
    expect(
      stack.sql(
        "SELECT rolsuper, rolcreaterole, has_schema_privilege(oid, 'public', 'CREATE') FROM pg_roles WHERE rolname = 'pagaqr_demo_app'",
      ),
    ).toBe("f|f|f");
    expect(
      stack.sql(
        "SELECT DISTINCT usename FROM pg_stat_activity WHERE datname = 'pagaqr_demo' AND usename <> 'pagaqr_owner'",
      ),
    ).toBe("pagaqr_demo_app");

    const created = await fetch(stack.url + "/api/store/orders", {
      method: "POST",
      headers: { origin: stack.url, "content-type": "application/json" },
      body: JSON.stringify({ items: [{ productId: "cafe-chiapas", quantity: 1 }] }),
      signal: AbortSignal.timeout(10_000),
    });
    expect(created.status).toBe(201);
    const orderId = /"([A-Za-z0-9_-]{22})"/.exec(await created.text())?.[1] ?? "";
    expect(orderId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    stack.run(...WITH_SIMULATOR, "stop", "--timeout", "10");
    stack.run(...WITH_SIMULATOR, "up", "-d", "--no-build", "--wait", "--wait-timeout", "120");
    expect(await stack.health()).toBe(200);
    expect(stack.sql(`SELECT count(*) FROM store_orders WHERE order_id = '${orderId}'`)).toBe("1");
  } finally {
    stack.down();
  }
}, 240_000);

test("keeps the store unhealthy while nobody prepared its database", async () => {
  const stack = demoStack();
  try {
    stack.run(...PROFILES, "up", "-d", "--no-build", "--wait", "--wait-timeout", "60", "demo-db");
    stack.run(...PROFILES, "up", "-d", "--no-build", "--no-deps", "demo");
    let status = 0;
    for (let tries = 0; tries < 30 && status === 0; tries++) {
      status = await stack.health();
      if (status === 0) await delay(1_000);
    }
    expect(status).toBe(503);
    await delay(6_000);
    expect(await stack.health()).toBe(503);
  } finally {
    stack.down();
  }
}, 120_000);

test("keeps the store unhealthy without the pey simulator", async () => {
  const stack = demoStack();
  try {
    // Compose's own exit code races the healthcheck's retries against the wait timeout, so the container decides.
    stack.attempt(...PROFILES, "up", "-d", "--no-build", "--wait", "--wait-timeout", "60");
    const container = stack.run("ps", "-a", "-q", "demo");
    expect(
      docker(["inspect", "--format", "{{.State.Health.Status}}", container]),
      "the store never turns healthy",
    ).not.toBe("healthy");
    expect(stack.run("ps", "-a", "--format", "{{.Service}} {{.ExitCode}}", "demo-prepare")).toBe(
      "demo-prepare 0",
    );
    expect(await stack.health()).toBe(503);
  } finally {
    stack.down();
  }
}, 120_000);

test("fails the step that needs a synthetic secret when it is missing", () => {
  const noApp = demoStack({ PAGAQR_STACK_APP_PASSWORD: "" });
  try {
    noApp.run(...PROFILES, "up", "-d", "--no-build", "--wait", "--wait-timeout", "60", "demo-db");
    const prepared = noApp.attempt(...PROFILES, "run", "--rm", "--no-deps", "demo-prepare");
    expect(prepared.status).not.toBe(0);
    expect(prepared.stderr + prepared.stdout).toContain("PAGAQR_APP_ROLE_PASSWORD: missing");
  } finally {
    noApp.down();
  }
  const noOwner = demoStack({ PAGAQR_STACK_DB_PASSWORD: "" });
  try {
    const started = noOwner.attempt(
      ...PROFILES,
      "up",
      "-d",
      "--no-build",
      "--wait",
      "--wait-timeout",
      "30",
      "demo-db",
    );
    expect(started.status).not.toBe(0);
  } finally {
    // Without the owner's password Compose refuses the whole file, so there may be nothing to take down.
    noOwner.attempt(...WITH_SIMULATOR, "down", "--volumes");
  }
}, 120_000);
