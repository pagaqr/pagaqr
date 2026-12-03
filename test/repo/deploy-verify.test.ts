import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import {
  type CheckRun,
  type Deployment,
  gateVerdict,
  projectOf,
  verifyDeployment,
} from "../../tools/deploy-verify.js";

interface Step {
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
}
interface Workflow {
  on?: Record<string, unknown>;
  permissions?: Record<string, string>;
  jobs?: Record<string, { name?: string; permissions?: Record<string, string>; steps?: Step[] }>;
}
const workflow = (name: string) =>
  parse(readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), "utf8")) as Workflow;

const run = (over: Partial<CheckRun> = {}): CheckRun => ({
  name: "pagaqr-ci-required",
  app: { slug: "github-actions" },
  status: "completed",
  conclusion: "success",
  started_at: "2026-12-03T08:00:00Z",
  ...over,
});

describe("the gate of the deployed SHA", () => {
  test("lets a deployment through when its SHA has a green gate", () => {
    expect(gateVerdict([run()])).toEqual({ ok: true });
  });

  test("refuses a deployment whose SHA has a red gate", () => {
    expect(gateVerdict([run({ conclusion: "failure" })])).toMatchObject({ ok: false });
  });

  test("refuses a SHA the CI never ran, and says how to run it", () => {
    const verdict = gateVerdict([]);
    expect(verdict.ok).toBe(false);
    expect(verdict.ok ? "" : verdict.reason).toContain("gh workflow run ci.yml");
  });

  test("counts only the GitHub Actions gate, and only finished", () => {
    expect(gateVerdict([run({ app: { slug: "otra-app" } })]).ok).toBe(false);
    expect(gateVerdict([run({ app: null })]).ok).toBe(false);
    expect(gateVerdict([run({ status: "in_progress", conclusion: null })]).ok).toBe(false);
    expect(gateVerdict([run({ name: "test" })]).ok).toBe(false);
  });

  test("follows the latest run of the gate", () => {
    const older = run({ started_at: "2026-12-03T08:00:00Z" });
    const newerRed = run({ started_at: "2026-12-03T09:00:00Z", conclusion: "failure" });
    expect(gateVerdict([older, newerRed]).ok).toBe(false);
    expect(gateVerdict([newerRed, run({ started_at: "2026-12-03T10:00:00Z" })]).ok).toBe(true);
  });
});

describe("which project a deployment belongs to", () => {
  const vars = { PAGAQR_DEMO_VERCEL_PROJECT: "pagaqr-demo", PAGAQR_PROBE_VERCEL_PROJECT: "pagaqr-sonda" };
  test("names the demo and the probe by the repository variables, and nothing else", () => {
    expect(projectOf("pagaqr-demo", vars)).toBe("demo");
    expect(projectOf("pagaqr-sonda", vars)).toBe("probe");
    expect(projectOf("otro", vars)).toBeUndefined();
    expect(projectOf("pagaqr-demo", {})).toBeUndefined();
    expect(projectOf("", { PAGAQR_DEMO_VERCEL_PROJECT: "" })).toBeUndefined();
  });
});

type Reply = { status: number; headers?: Record<string, string>; body?: unknown };
const CSP =
  "default-src 'self'; script-src 'self' 'nonce-abc123' 'strict-dynamic'; style-src 'self' 'nonce-abc123'";
const HTML_HEADERS = {
  "content-security-policy": CSP,
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
};
const NO_STORE = { "cache-control": "private, no-store" };
const ORDER_STATUS = "GET /api/pagaqr/orders/AAAAAAAAAAAAAAAAAAAAAA/status";

function demoReplies(environment: "production" | "preview"): Record<string, Reply> {
  return {
    "GET /": { status: 200, headers: HTML_HEADERS },
    "GET /vista-de-pago": { status: 404 },
    "PUT /api/pagaqr/charge": { status: 405, headers: { allow: "POST", ...NO_STORE } },
    "GET /api/pagaqr/cron": { status: 401, headers: NO_STORE },
    [ORDER_STATUS]:
      environment === "production"
        ? { status: 404, headers: NO_STORE, body: { error: "order_not_found" } }
        : { status: 503, headers: NO_STORE, body: { error: "unavailable" } },
  };
}
const probeReplies = (): Record<string, Reply> => ({
  "GET /api/pey-capture": { status: 405, headers: { allow: "POST", "cache-control": "no-store" } },
  "POST /api/pey-capture": { status: 401, headers: { "cache-control": "no-store" } },
  "GET /api/capture-purge": { status: 401, headers: { "cache-control": "no-store" } },
});

function site(replies: Record<string, Reply>) {
  const seen: { key: string; headers: Headers; redirect: string | undefined }[] = [];
  const fetch = (input: URL, init?: RequestInit) => {
    const url = new URL(input);
    const key = `${init?.method ?? "GET"} ${url.pathname}`;
    seen.push({ key, headers: new Headers(init?.headers), redirect: init?.redirect });
    const reply = replies[key];
    if (!reply) return Promise.resolve(new Response(null, { status: 418 }));
    const body = reply.body === undefined ? null : JSON.stringify(reply.body);
    return Promise.resolve(new Response(body, { status: reply.status, headers: reply.headers ?? {} }));
  };
  return { fetch: fetch as unknown as typeof globalThis.fetch, seen };
}

const deployment = (over: Partial<Deployment> = {}): Deployment => ({
  project: "demo",
  environment: "production",
  url: "https://pagaqr-demo-abc.vercel.app",
  ...over,
});

describe("the surface of a deployment", () => {
  test("accepts the demo as the store serves it, in production and in preview", async () => {
    expect(await verifyDeployment(deployment(), site(demoReplies("production")).fetch)).toEqual([]);
    const preview = deployment({ environment: "preview" });
    expect(await verifyDeployment(preview, site(demoReplies("preview")).fetch)).toEqual([]);
  });

  test.each([
    ["GET /", { status: 200, headers: { ...HTML_HEADERS, "content-security-policy": "script-src 'self'" } }],
    [
      "GET /",
      {
        status: 200,
        headers: {
          ...HTML_HEADERS,
          "content-security-policy": "script-src 'self' 'nonce-abc' 'unsafe-inline'",
        },
      },
    ],
    ["GET /", { status: 200, headers: { ...HTML_HEADERS, "x-content-type-options": "" } }],
    ["GET /", { status: 200, headers: { ...HTML_HEADERS, "referrer-policy": "origin" } }],
    ["GET /", { status: 200, headers: { ...HTML_HEADERS, "strict-transport-security": "" } }],
    ["GET /", { status: 500, headers: HTML_HEADERS }],
    ["GET /vista-de-pago", { status: 200 }],
    ["PUT /api/pagaqr/charge", { status: 405, headers: { allow: "GET, POST", ...NO_STORE } }],
    ["PUT /api/pagaqr/charge", { status: 405, headers: { allow: "POST" } }],
    ["GET /api/pagaqr/cron", { status: 200, headers: NO_STORE }],
  ] as [string, Reply][])("fails the demo when %s answers otherwise (case %#)", async (key, reply) => {
    const replies = { ...demoReplies("production"), [key]: reply };
    const failures = await verifyDeployment(deployment(), site(replies).fetch);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain(key.split(" ")[1]);
  });

  test("requires the payments to start in production", async () => {
    const replies = { ...demoReplies("production"), [ORDER_STATUS]: demoReplies("preview")[ORDER_STATUS]! };
    expect(await verifyDeployment(deployment(), site(replies).fetch)).toHaveLength(1);
  });

  test("requires a preview without pey credentials", async () => {
    const replies = { ...demoReplies("preview"), [ORDER_STATUS]: demoReplies("production")[ORDER_STATUS]! };
    const preview = deployment({ environment: "preview" });
    expect(await verifyDeployment(preview, site(replies).fetch)).toHaveLength(1);
  });

  test("accepts the probe in production and checks each of its doors", async () => {
    const probe = deployment({ project: "probe" });
    expect(await verifyDeployment(probe, site(probeReplies()).fetch)).toEqual([]);
    for (const key of Object.keys(probeReplies())) {
      const replies = { ...probeReplies(), [key]: { status: 200 } };
      expect(await verifyDeployment(probe, site(replies).fetch), key).toHaveLength(1);
    }
  });

  test("refuses a probe outside production, a URL that is not HTTPS and an unknown project", async () => {
    const probe = deployment({ project: "probe", environment: "preview" });
    expect(await verifyDeployment(probe, site(probeReplies()).fetch)).not.toEqual([]);
    const plain = deployment({ url: "http://pagaqr-demo-abc.vercel.app" });
    expect(await verifyDeployment(plain, site(demoReplies("production")).fetch)).not.toEqual([]);
    const unknown = deployment({ project: undefined });
    expect(await verifyDeployment(unknown, site(demoReplies("production")).fetch)).not.toEqual([]);
  });

  test("sends the protection bypass only when there is one, and never follows a redirect", async () => {
    const withBypass = site(demoReplies("production"));
    await verifyDeployment(deployment({ bypassSecret: "secreto-de-bypass" }), withBypass.fetch);
    expect(
      withBypass.seen.every((r) => r.headers.get("x-vercel-protection-bypass") === "secreto-de-bypass"),
    ).toBe(true);
    expect(withBypass.seen.every((r) => r.redirect === "manual")).toBe(true);
    const without = site(demoReplies("production"));
    await verifyDeployment(deployment(), without.fetch);
    expect(without.seen.some((r) => r.headers.has("x-vercel-protection-bypass"))).toBe(false);
  });

  test("turns a request that cannot complete into a failure, not a crash", async () => {
    const down = (() => Promise.reject(new TypeError("fetch failed"))) as typeof fetch;
    const failures = await verifyDeployment(deployment(), down);
    expect(failures.length).toBeGreaterThan(0);
  });
});

describe("the deploy-verify workflow", () => {
  const definition = workflow("deploy-verify.yml");
  const job = definition.jobs?.["verify"];

  test("runs only when Vercel says a deployment is ready, before its checks", () => {
    expect(definition.on).toEqual({ repository_dispatch: { types: ["vercel.deployment.ready"] } });
    expect(job?.name).toBe("pagaqr-deploy-verify");
  });

  test("holds no more permissions than it uses", () => {
    expect(definition.permissions).toEqual({});
    expect(job?.permissions).toEqual({
      actions: "read",
      checks: "read",
      contents: "read",
      statuses: "write",
    });
  });

  test("reports to Vercel before it verifies", () => {
    const steps = job?.steps ?? [];
    expect(steps[0]?.uses).toBe(
      "vercel/repository-dispatch/actions/status@30f760c6640485cd92f8c785ef361382555fb712",
    );
    const checkout = steps.find((s) => s.uses?.startsWith("actions/checkout@"));
    expect(checkout?.with).toMatchObject({
      ref: "${{ github.event.client_payload.git.sha }}",
      "persist-credentials": false,
    });
    for (const step of steps) if (step.uses) expect(step.uses).toMatch(/@[0-9a-f]{40}$/);
    const verify = steps.find((s) => s.run?.includes("tools/deploy-verify.ts"));
    expect(verify?.env).toMatchObject({
      GH_TOKEN: "${{ github.token }}",
      PAGAQR_DEMO_VERCEL_PROJECT: "${{ vars.PAGAQR_DEMO_VERCEL_PROJECT }}",
      PAGAQR_PROBE_VERCEL_PROJECT: "${{ vars.PAGAQR_PROBE_VERCEL_PROJECT }}",
      VERCEL_AUTOMATION_BYPASS_SECRET: "${{ secrets.VERCEL_AUTOMATION_BYPASS_SECRET }}",
    });
  });
});

describe("pey credentials and the CI", () => {
  test("lets the CI run again for a SHA already pushed", () => {
    expect(Object.keys(workflow("ci.yml").on ?? {})).toContain("workflow_dispatch");
  });

  test("checks the environment of the CI for real pey credentials", () => {
    const steps = workflow("ci.yml").jobs?.["test"]?.steps ?? [];
    expect(steps.some((s) => s.run === "pnpm exec jiti packages/check/src/cli/bin.ts env")).toBe(true);
  });

  test("checks the environment before building the demo", () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../../apps/demo/package.json", import.meta.url), "utf8"),
    ) as { scripts: Record<string, string> };
    expect(manifest.scripts["build"]).toMatch(/&& pagaqr-check env && next build$/);
  });

  test("hands pey secrets to no workflow but the protected contract", () => {
    const names = readdirSync(new URL("../../.github/workflows/", import.meta.url)).filter(
      (name) => /\.ya?ml$/.test(name) && name !== "pey-contract.yml",
    );
    expect(names).toContain("ci.yml");
    for (const name of names) {
      const text = readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), "utf8");
      expect(text, name).not.toMatch(/secrets\.PEY_/);
    }
  });
});
