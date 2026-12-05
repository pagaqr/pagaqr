import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import {
  type Deployment,
  type Job,
  type Payload,
  type VercelDeployment,
  type WorkflowRun,
  bypassSecretFor,
  directive,
  directives,
  finalState,
  gateVerdict,
  hstsSeconds,
  identityProblem,
  latestCiRun,
  projectOf,
  readPayload,
  statusContext,
  verifyCandidate,
  verifyDeployment,
} from "../../tools/deploy-verify.js";

interface Step {
  id?: string;
  if?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
}
interface Workflow {
  on?: Record<string, unknown>;
  permissions?: Record<string, string>;
  jobs?: Record<
    string,
    { name?: string; permissions?: Record<string, string>; env?: Record<string, string>; steps?: Step[] }
  >;
}
const workflow = (name: string) =>
  parse(readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), "utf8")) as Workflow;

const SHA = "a".repeat(40);
const ciRun = (over: Partial<WorkflowRun> = {}): WorkflowRun => ({
  id: 1,
  path: ".github/workflows/ci.yml",
  head_sha: SHA,
  head_branch: "main",
  created_at: "2026-12-03T08:00:00Z",
  status: "completed",
  conclusion: "success",
  ...over,
});
const gateJob = (over: Partial<Job> = {}): Job => ({
  name: "pagaqr-ci-required",
  status: "completed",
  conclusion: "success",
  ...over,
});
describe("the gate of the deployed SHA", () => {
  test("lets a deployment through when the latest CI run of its SHA has a green gate", () => {
    expect(gateVerdict(ciRun(), [gateJob({ name: "test" }), gateJob()])).toEqual({ ok: true });
  });

  test("refuses a deployment whose SHA has a red gate", () => {
    expect(gateVerdict(ciRun({ conclusion: "failure" }), [gateJob({ conclusion: "failure" })]).ok).toBe(
      false,
    );
    expect(gateVerdict(ciRun(), [gateJob({ conclusion: "cancelled" })]).ok).toBe(false);
    expect(gateVerdict(ciRun(), [gateJob({ name: "test" })]).ok).toBe(false);
  });

  test("refuses a SHA the CI never ran, and says how to run it", () => {
    const verdict = gateVerdict(undefined, []);
    expect(verdict.ok).toBe(false);
    expect(verdict.ok ? "" : verdict.reason).toContain("gh workflow run ci.yml");
  });

  test("refuses while the latest run of the SHA is still going, even after an older green one", () => {
    const olderGreen = ciRun({ id: 1, created_at: "2026-12-03T08:00:00Z" });
    const newerQueued = ciRun({
      id: 2,
      created_at: "2026-12-03T09:00:00Z",
      status: "queued",
      conclusion: null,
    });
    const latest = latestCiRun([olderGreen, newerQueued], SHA);
    expect(latest?.id).toBe(2);
    expect(gateVerdict(latest, [gateJob()]).ok).toBe(false);
  });

  test("follows the latest run, by creation and then by id", () => {
    const runs = [
      ciRun({ id: 5, created_at: "2026-12-03T08:00:00Z" }),
      ciRun({ id: 9, created_at: "2026-12-03T10:00:00Z" }),
      ciRun({ id: 7, created_at: "2026-12-03T10:00:00Z" }),
    ];
    expect(latestCiRun(runs, SHA)?.id).toBe(9);
  });

  test("counts only runs of ci.yml for exactly that SHA", () => {
    expect(latestCiRun([ciRun({ path: ".github/workflows/other.yml" })], SHA)).toBeUndefined();
    expect(latestCiRun([ciRun({ head_sha: "b".repeat(40) })], SHA)).toBeUndefined();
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

  test("gives each project only its own bypass secret", () => {
    const env = { VERCEL_DEMO_BYPASS_SECRET: "demo-secreto", VERCEL_PROBE_BYPASS_SECRET: "sonda-secreto" };
    expect(bypassSecretFor("demo", env)).toBe("demo-secreto");
    expect(bypassSecretFor("probe", env)).toBe("sonda-secreto");
    expect(bypassSecretFor(undefined, env)).toBeUndefined();
    expect(bypassSecretFor("demo", { VERCEL_DEMO_BYPASS_SECRET: "" })).toBeUndefined();
  });
});

const PAYLOAD: Payload = {
  id: "dpl_abc123",
  sha: SHA,
  url: "https://pagaqr-demo-abc-equipo.vercel.app",
  environment: "production",
  projectName: "pagaqr-demo",
};
const CONFIRMED: VercelDeployment = {
  url: "pagaqr-demo-abc-equipo.vercel.app",
  name: "pagaqr-demo",
  target: "production",
  readyState: "READY",
  meta: { githubCommitSha: SHA },
};

describe("which deployment it is, by Vercel's own account", () => {
  test("accepts the deployment Vercel attributes to the same project, commit and target", () => {
    expect(identityProblem(PAYLOAD, CONFIRMED)).toBe("");
    expect(identityProblem({ ...PAYLOAD, environment: "preview" }, { ...CONFIRMED, target: null })).toBe("");
  });

  test("matches the environment exactly: production to production, preview to no target, nothing else", () => {
    expect(
      identityProblem({ ...PAYLOAD, environment: "preview" }, { ...CONFIRMED, target: "staging" }),
    ).not.toBe("");
    expect(identityProblem({ ...PAYLOAD, environment: "" }, { ...CONFIRMED, target: null })).not.toBe("");
    expect(
      identityProblem({ ...PAYLOAD, environment: "staging" }, { ...CONFIRMED, target: "staging" }),
    ).not.toBe("");
    expect(
      identityProblem({ ...PAYLOAD, environment: "production" }, { ...CONFIRMED, target: null }),
    ).not.toBe("");
  });

  test.each([
    ["project", { ...CONFIRMED, name: "otro" }],
    ["commit", { ...CONFIRMED, meta: { githubCommitSha: "b".repeat(40) } }],
    ["commit missing", { ...CONFIRMED, meta: {} }],
    ["target", { ...CONFIRMED, target: null }],
    ["state", { ...CONFIRMED, readyState: "BUILDING" }],
  ] as [string, VercelDeployment][])("refuses a deployment that differs in its %s", (_what, deployment) => {
    expect(identityProblem(PAYLOAD, deployment)).not.toBe("");
  });

  test("reads the payload, and refuses one without a valid SHA or deployment id", () => {
    const event = {
      client_payload: {
        id: "dpl_abc123",
        url: PAYLOAD.url,
        environment: "production",
        git: { sha: SHA },
        project: { name: "pagaqr-demo" },
      },
    };
    expect(readPayload(event)).toEqual(PAYLOAD);
    expect(() =>
      readPayload({ client_payload: { ...event.client_payload, git: { sha: "main" } } }),
    ).toThrow();
    expect(() => readPayload({ client_payload: { ...event.client_payload, id: "../x" } })).toThrow();
  });
});

describe("reading security headers", () => {
  test("reads a CSP directive by its exact name", () => {
    expect(directive("script-src-elem 'nonce-x'; script-src 'self'", "script-src")).toEqual(["'self'"]);
    expect(directive("default-src 'self'", "script-src")).toBeUndefined();
  });

  test("reads the HSTS max-age, and zero when it is missing or malformed", () => {
    expect(hstsSeconds("max-age=31536000; includeSubDomains")).toBe(31536000);
    expect(hstsSeconds('max-age="31536000"')).toBe(31536000);
    expect(hstsSeconds("includeSubDomains; max-age=0")).toBe(0);
    expect(hstsSeconds('max-age="31536000')).toBe(0);
    expect(hstsSeconds('max-age=31536000"')).toBe(0);
    expect(hstsSeconds('foo="; max-age=31536000"; max-age=0')).toBe(0);
    expect(hstsSeconds('foo="\\"; max-age=31536000"')).toBe(0);
    expect(hstsSeconds("")).toBe(0);
  });

  test("reads Cache-Control directives without splitting a quoted argument", () => {
    expect(directives("private, no-store")).toEqual(["private", "no-store"]);
    expect(directives('private="set-cookie, no-store"')).toEqual(['private="set-cookie, no-store"']);
    expect(directives('private="a\\", no-store"')).toEqual(['private="a\\", no-store"']);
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
    "GET /api/pagaqr/cron": cronReply(environment),
    [ORDER_STATUS]:
      environment === "production"
        ? { status: 404, headers: NO_STORE, body: { error: "order_not_found" } }
        : { status: 503, headers: NO_STORE, body: { error: "unavailable" } },
  };
}
const probeReplies = (): Record<string, Reply> => ({
  "GET /api/pey-capture": { status: 404 },
  "POST /api/pey-capture": { status: 404 },
  "GET /api/capture-purge": { status: 404 },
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
  url: "https://pagaqr-demo-abc-equipo.vercel.app",
  ...over,
});

describe("the surface of a deployment", () => {
  test("accepts the demo as the store serves it, in production and in preview", async () => {
    expect(await verifyDeployment(deployment(), site(demoReplies("production")).fetch)).toEqual([]);
    const preview = deployment({ environment: "preview" });
    expect(await verifyDeployment(preview, site(demoReplies("preview")).fetch)).toEqual([]);
  });

  const withHeader = (name: string, value: string): Reply => ({
    status: 200,
    headers: { ...HTML_HEADERS, [name]: value },
  });
  test.each([
    ["GET /", withHeader("content-security-policy", "script-src 'self'")],
    ["GET /", withHeader("content-security-policy", "script-src 'self' 'nonce-abc' 'unsafe-inline'")],
    [
      "GET /",
      withHeader("content-security-policy", "script-src-elem 'nonce-abc'; script-src 'unsafe-inline'"),
    ],
    ["GET /", withHeader("content-security-policy", "default-src 'self'")],
    ["GET /", withHeader("x-content-type-options", "")],
    ["GET /", withHeader("referrer-policy", "origin")],
    ["GET /", withHeader("strict-transport-security", "")],
    ["GET /", withHeader("strict-transport-security", "max-age=0")],
    ["GET /", { status: 302, headers: { ...HTML_HEADERS, location: "https://otro.example" } }],
    ["GET /", { status: 500, headers: HTML_HEADERS }],
    ["GET /vista-de-pago", { status: 200 }],
    ["PUT /api/pagaqr/charge", { status: 405, headers: { allow: "GET, POST", ...NO_STORE } }],
    ["PUT /api/pagaqr/charge", { status: 405, headers: { allow: "POST" } }],
    ["PUT /api/pagaqr/charge", { status: 405, headers: { allow: "POST", "cache-control": "x-no-store" } }],
    [
      "PUT /api/pagaqr/charge",
      { status: 405, headers: { allow: "POST", "cache-control": 'private="x, no-store"' } },
    ],
    ["GET /", withHeader("strict-transport-security", 'max-age="31536000')],
    ["GET /api/pagaqr/cron", { status: 200, headers: NO_STORE }],
    ["GET /api/pagaqr/cron", { status: 401 }],
  ] as [string, Reply][])("fails the demo when %s answers otherwise (case %#)", async (key, reply) => {
    const replies = { ...demoReplies("production"), [key]: reply };
    const failures = await verifyDeployment(deployment(), site(replies).fetch);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain(key.split(" ")[1]);
  });

  test("refuses an HSTS max-age hidden in another directive's argument", async () => {
    const value = 'foo="x; max-age=31536000; y"; max-age=0';
    const replies = { ...demoReplies("production"), "GET /": withHeader("strict-transport-security", value) };
    expect(await verifyDeployment(deployment(), site(replies).fetch)).toEqual([
      "GET /: strict-transport-security: HSTS ausente o de menos de un año",
    ]);
  });

  test("refuses a no-store hidden in a quoted Cache-Control argument", async () => {
    for (const value of ['private="a, no-store, b"', 'private="a\\", no-store, b"']) {
      const replies = {
        ...demoReplies("production"),
        "PUT /api/pagaqr/charge": { status: 405, headers: { allow: "POST", "cache-control": value } },
      };
      expect(await verifyDeployment(deployment(), site(replies).fetch), value).toEqual([
        "PUT /api/pagaqr/charge: cache-control: sin no-store",
      ]);
    }
  });

  test("refuses an HSTS policy shorter than a year", async () => {
    for (const value of ["max-age=0", "max-age=86400; includeSubDomains"]) {
      const replies = {
        ...demoReplies("production"),
        "GET /": withHeader("strict-transport-security", value),
      };
      expect(await verifyDeployment(deployment(), site(replies).fetch), value).toEqual([
        "GET /: strict-transport-security: HSTS ausente o de menos de un año",
      ]);
    }
  });

  test("requires the payments to start in production", async () => {
    for (const reply of [
      { status: 503, headers: NO_STORE, body: { error: "unavailable" } },
      { status: 404, headers: NO_STORE, body: { error: "unavailable" } },
      { status: 404, body: { error: "order_not_found" } },
    ]) {
      const replies = { ...demoReplies("production"), [ORDER_STATUS]: reply };
      expect(await verifyDeployment(deployment(), site(replies).fetch)).toHaveLength(1);
    }
  });

  test("requires a preview without pey credentials", async () => {
    const preview = deployment({ environment: "preview" });
    for (const reply of [
      { status: 404, headers: NO_STORE, body: { error: "order_not_found" } },
      { status: 200, headers: NO_STORE, body: { error: "unavailable" } },
    ]) {
      const replies = { ...demoReplies("preview"), [ORDER_STATUS]: reply };
      expect(await verifyDeployment(preview, site(replies).fetch)).toHaveLength(1);
    }
  });

  test("accepts a probe candidate that answers only on its stable host", async () => {
    const probe = deployment({ project: "probe" });
    expect(await verifyDeployment(probe, site(probeReplies()).fetch)).toEqual([]);
    for (const key of Object.keys(probeReplies())) {
      for (const status of [200, 401, 405]) {
        const replies = { ...probeReplies(), [key]: { status } };
        expect(await verifyDeployment(probe, site(replies).fetch), `${key} ${String(status)}`).toHaveLength(
          1,
        );
      }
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

  test("sends the protection bypass when there is one, and never follows a redirect", async () => {
    const own = site(demoReplies("production"));
    await verifyDeployment(deployment({ bypassSecret: "secreto-de-bypass" }), own.fetch);
    expect(own.seen.every((r) => r.headers.get("x-vercel-protection-bypass") === "secreto-de-bypass")).toBe(
      true,
    );
    expect(own.seen.every((r) => r.redirect === "manual")).toBe(true);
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

function world(over: { runs?: WorkflowRun[]; jobs?: Job[]; vercel?: VercelDeployment | number } = {}) {
  const calls: { url: string; headers: Headers }[] = [];
  const replies = demoReplies("production");
  const fetcher = (input: string | URL, init?: RequestInit) => {
    const url = new URL(input);
    calls.push({ url: url.href, headers: new Headers(init?.headers) });
    const ok = (body: unknown) => Promise.resolve(Response.json(body));
    if (url.host === "api.github.com" && url.pathname.endsWith("/actions/workflows/ci.yml/runs"))
      return ok({ workflow_runs: over.runs ?? [ciRun({ id: 42 })] });
    if (url.host === "api.github.com" && url.pathname.endsWith("/actions/runs/42/jobs"))
      return ok({ jobs: over.jobs ?? [gateJob()] });
    if (url.host === "api.vercel.com") {
      if (typeof over.vercel === "number")
        return Promise.resolve(new Response(null, { status: over.vercel }));
      return ok(over.vercel ?? CONFIRMED);
    }
    const reply = replies[`${init?.method ?? "GET"} ${url.pathname}`];
    if (!reply) return Promise.resolve(new Response(null, { status: 418 }));
    const body = reply.body === undefined ? null : JSON.stringify(reply.body);
    return Promise.resolve(new Response(body, { status: reply.status, headers: reply.headers ?? {} }));
  };
  return { fetcher: fetcher as unknown as typeof fetch, calls };
}
const ENV = {
  GITHUB_REPOSITORY: "pagaqr/pagaqr",
  GH_TOKEN: "gh-token",
  VERCEL_TOKEN: "vercel-token",
  PAGAQR_DEMO_VERCEL_PROJECT: "pagaqr-demo",
  VERCEL_DEMO_BYPASS_SECRET: "demo-secreto",
};
const probed = (calls: { url: string; headers: Headers }[]) =>
  calls.filter((c) => !/api\.(github|vercel)\.com/.test(c.url));

describe("verifying a candidate end to end", () => {
  test("waits for the deployed SHA only while its CI is missing or running", async () => {
    const { fetcher, calls } = world();
    const stages = [
      { workflow_runs: [ciRun({ id: 42, head_sha: "b".repeat(40) })] },
      { workflow_runs: [ciRun({ id: 42, status: "in_progress", conclusion: null })] },
    ];
    let pauses = 0;
    const early: typeof fetch = (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/workflows/ci.yml/runs?") && stages.length > 0)
        return Promise.resolve(Response.json(stages.shift()));
      return fetcher(input, init);
    };
    const retry = () => {
      expect(probed(calls)).toEqual([]);
      pauses++;
      return Promise.resolve(pauses <= 2);
    };
    const outcome = await verifyCandidate(PAYLOAD, ENV, early, retry).then(
      () => "verified",
      (cause: unknown) => (cause instanceof Error ? cause.message : "failed"),
    );
    expect(outcome).toBe("verified");
    expect(pauses).toBe(2);
    expect(probed(calls)).toHaveLength(5);
  });

  test("does not retry a completed red gate", async () => {
    const { fetcher, calls } = world({ jobs: [gateJob({ conclusion: "failure" })] });
    let pauses = 0;
    await expect(
      verifyCandidate(PAYLOAD, ENV, fetcher, () => {
        pauses++;
        return Promise.resolve(false);
      }),
    ).rejects.toThrow(/no está en verde/);
    expect(pauses).toBe(0);
    expect(probed(calls)).toEqual([]);
  });

  test("asks GitHub for this SHA's ci.yml runs and that run's jobs, then Vercel for this deployment", async () => {
    const { fetcher, calls } = world();
    await expect(verifyCandidate(PAYLOAD, ENV, fetcher)).resolves.toBeUndefined();
    expect(calls[0]?.url).toBe(
      `https://api.github.com/repos/pagaqr/pagaqr/actions/workflows/ci.yml/runs?head_sha=${SHA}&per_page=100&branch=main`,
    );
    expect(calls[1]?.url).toBe(
      "https://api.github.com/repos/pagaqr/pagaqr/actions/runs/42/jobs?filter=latest&per_page=100",
    );
    expect(calls[2]?.url).toBe("https://api.vercel.com/v13/deployments/dpl_abc123");
    expect(calls[2]?.headers.get("authorization")).toBe("Bearer vercel-token");
    expect(probed(calls).every((c) => c.url.startsWith("https://pagaqr-demo-abc-equipo.vercel.app/"))).toBe(
      true,
    );
    expect(probed(calls).length).toBe(5);
  });

  test("probes the URL Vercel confirms, never the one the event carries", async () => {
    const { fetcher, calls } = world({ vercel: { ...CONFIRMED, url: "pagaqr-demo-real-equipo.vercel.app" } });
    await verifyCandidate({ ...PAYLOAD, url: "https://elsewhere.example.mx" }, ENV, fetcher);
    expect(probed(calls).every((c) => c.url.startsWith("https://pagaqr-demo-real-equipo.vercel.app/"))).toBe(
      true,
    );
    expect(probed(calls).every((c) => c.headers.get("x-vercel-protection-bypass") === "demo-secreto")).toBe(
      true,
    );
  });

  test("never reaches the candidate when the gate or Vercel's account says no", async () => {
    for (const over of [
      { runs: [ciRun({ id: 42, status: "queued", conclusion: null })] },
      { jobs: [gateJob({ conclusion: "failure" })] },
      { vercel: { ...CONFIRMED, meta: { githubCommitSha: "b".repeat(40) } } },
      { vercel: 404 },
    ]) {
      const { fetcher, calls } = world(over);
      await expect(verifyCandidate(PAYLOAD, ENV, fetcher), JSON.stringify(over)).rejects.toThrow();
      expect(probed(calls), JSON.stringify(over)).toEqual([]);
    }
  });

  test("never probes a deployment Vercel places in another environment", async () => {
    const { fetcher, calls } = world({ vercel: { ...CONFIRMED, target: "staging" } });
    const outcome = await verifyCandidate({ ...PAYLOAD, environment: "preview" }, ENV, fetcher).then(
      () => "resolved",
      (cause: unknown) => (cause instanceof Error ? cause.message : "rejected"),
    );
    expect(probed(calls)).toEqual([]);
    expect(outcome).toMatch(/ambiente/);
  });

  test("refuses to judge without a Vercel token", async () => {
    const { fetcher, calls } = world();
    const withoutToken = { ...ENV, VERCEL_TOKEN: undefined };
    await expect(verifyCandidate(PAYLOAD, withoutToken, fetcher)).rejects.toThrow(/VERCEL_TOKEN/);
    expect(probed(calls)).toEqual([]);
  });

  test("names the team when there is one", async () => {
    const { fetcher, calls } = world();
    await verifyCandidate(PAYLOAD, { ...ENV, VERCEL_TEAM_ID: "team_123" }, fetcher);
    expect(calls[2]?.url).toBe("https://api.vercel.com/v13/deployments/dpl_abc123?teamId=team_123");
  });
});

describe("the status Vercel waits for", () => {
  test("is green only when the verification step succeeded", () => {
    expect(finalState("success")).toBe("success");
    for (const outcome of ["failure", "cancelled", "skipped", ""])
      expect(finalState(outcome), outcome).toBe("failure");
  });

  test("is named by project and environment", () => {
    expect(statusContext("pagaqr-demo", "production")).toBe(
      "pagaqr-deploy-verify (pagaqr-demo - production)",
    );
  });
});

describe("the deploy-verify workflow", () => {
  const definition = workflow("deploy-verify.yml");
  const job = definition.jobs?.["verify"];
  const steps = job?.steps ?? [];

  test("verifies only Vercel ready events and reserves manual dispatch for configuration", () => {
    expect(definition.on).toEqual({
      repository_dispatch: { types: ["vercel.deployment.ready", "pagaqr.vercel.configure"] },
    });
    expect(job?.name).toBe("pagaqr-deploy-verify");
  });

  test("holds no more permissions than it uses", () => {
    expect(definition.permissions).toEqual({});
    expect(job?.permissions).toEqual({ actions: "read", contents: "read", statuses: "write" });
  });

  test("runs the verifier of the default branch, never the deployed SHA's", () => {
    const checkout = steps.find((s) => s.uses?.startsWith("actions/checkout@"));
    expect(checkout?.with).toEqual({ "persist-credentials": false });
    for (const step of steps) if (step.uses) expect(step.uses).toMatch(/@[0-9a-f]{40}$/);
  });

  test("marks pending before it verifies, and reports the outcome of the verification step always", () => {
    const runs = steps.map((s) => s.run ?? "");
    const pending = runs.indexOf("node tools/deploy-verify.ts pending");
    const verify = steps.findIndex((s) => s.id === "verify");
    const report = runs.indexOf("node tools/deploy-verify.ts report");
    expect(pending).toBeGreaterThanOrEqual(0);
    expect(pending).toBeLessThan(verify);
    expect(verify).toBeLessThan(report);
    expect(steps[verify]?.run).toBe("node tools/deploy-verify.ts verify");
    expect(steps[report]?.if).toBe("${{ always() }}");
    expect(steps[report]?.env).toEqual({ PAGAQR_VERIFY_OUTCOME: "${{ steps.verify.outcome }}" });
    expect(steps[verify]?.env).toEqual({
      PAGAQR_DEMO_VERCEL_PROJECT: "${{ vars.PAGAQR_DEMO_VERCEL_PROJECT }}",
      PAGAQR_PROBE_VERCEL_PROJECT: "${{ vars.PAGAQR_PROBE_VERCEL_PROJECT }}",
      VERCEL_TEAM_ID: "${{ vars.VERCEL_TEAM_ID }}",
      VERCEL_TOKEN: "${{ secrets.VERCEL_TOKEN }}",
      VERCEL_DEMO_BYPASS_SECRET: "${{ secrets.VERCEL_DEMO_BYPASS_SECRET }}",
      VERCEL_PROBE_BYPASS_SECRET: "${{ secrets.VERCEL_PROBE_BYPASS_SECRET }}",
    });
    expect(job?.env).toEqual({ GH_TOKEN: "${{ github.token }}" });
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

function cronReply(environment: "production" | "preview"): Reply {
  return environment === "preview"
    ? { status: 503, headers: NO_STORE, body: { error: "unavailable" } }
    : { status: 401, headers: NO_STORE };
}

test("accepts unavailable payments only in an authenticated preview", async () => {
  const replies = demoReplies("preview");
  expect(await verifyDeployment(deployment({ environment: "preview" }), site(replies).fetch)).toEqual([]);
  expect(await verifyDeployment(deployment(), site(replies).fetch)).toEqual([
    "GET /api/pagaqr/cron: respondió 503, se esperaba 401",
    ORDER_STATUS + ": respondió 503, se esperaba 404",
  ]);
});

test("refuses credentials returned in preview headers or bodies without echoing them", async () => {
  const trap = "synthetic-preview-" + SHA.slice(0, 12);
  const preview = deployment({ environment: "preview", bypassSecret: trap });
  for (const reply of [
    { status: 200, headers: { ...HTML_HEADERS, "x-render": trap } },
    { status: 200, headers: HTML_HEADERS, body: { value: trap } },
  ]) {
    const failures = await verifyDeployment(
      preview,
      site({ ...demoReplies("preview"), "GET /": reply }).fetch,
    );
    expect(failures).toEqual(["GET /: la respuesta del preview contiene una credencial del verificador"]);
    expect(JSON.stringify(failures)).not.toContain(trap);
  }
});

test("reports a successful preview separately from a verified production deployment", async () => {
  const { finalDescription } = await import("../../tools/deploy-verify.js");
  expect(typeof finalDescription).toBe("function");
  expect(finalDescription("preview", "success")).toBe("Preview verificado · pagos sin configurar");
  expect(finalDescription("production", "success")).toBe("Gate en verde y despliegue verificado");
  expect(finalDescription("preview", "failure")).toBe("Ver la corrida");
});

test("authorizes only the latest verifiable gate for the deployed commit", () => {
  const matching = ciRun({ id: 42 });
  const stale = ciRun({ id: 40 });
  const other = ciRun({ id: 43, head_sha: "b".repeat(40) });
  const selected = latestCiRun([other, stale, matching], SHA);
  expect(selected).toBe(matching);
  expect(gateVerdict(selected, [gateJob()])).toEqual({ ok: true });
  expect(gateVerdict(latestCiRun([other], SHA), [gateJob()])).toMatchObject({ ok: false });
  expect(gateVerdict(selected, [])).toMatchObject({ ok: false });
  expect(gateVerdict(selected, [gateJob({ status: "in_progress", conclusion: null })])).toMatchObject({
    ok: false,
  });
  expect(gateVerdict(selected, [gateJob({ conclusion: "failure" })])).toMatchObject({ ok: false });
});

const recordedCi = JSON.parse(
  readFileSync(new URL("./support/deploy-verify-runs.json", import.meta.url), "utf8"),
) as {
  production: { workflow_runs: (WorkflowRun & { updated_at: string })[] };
  feature: { workflow_runs: WorkflowRun[] };
  featureMain: { workflow_runs: WorkflowRun[] };
  featurePage1: { workflow_runs: WorkflowRun[] };
  featurePage2: { workflow_runs: WorkflowRun[] };
};

test("uses only main CI for a production deployment", async () => {
  const [feature] = recordedCi.feature.workflow_runs;
  const [main] = recordedCi.production.workflow_runs;
  if (!feature || !main) throw new Error("Incomplete CI fixture");
  expect(latestCiRun(recordedCi.feature.workflow_runs, feature.head_sha, "main")).toBeUndefined();
  const queriedBranches: (string | null)[] = [];
  const jobRuns: number[] = [];
  const api: typeof fetch = (input) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.pathname.endsWith("/actions/workflows/ci.yml/runs")) {
      const branch = url.searchParams.get("branch");
      queriedBranches.push(branch);
      const page =
        url.searchParams.get("head_sha") === main.head_sha
          ? recordedCi.production
          : branch === "main"
            ? recordedCi.featureMain
            : recordedCi.feature;
      return Promise.resolve(Response.json(page));
    }
    jobRuns.push(Number(url.pathname.split("/").at(-2)));
    return Promise.resolve(Response.json({ jobs: [gateJob()] }));
  };
  const withoutVercel = { ...ENV, VERCEL_TOKEN: undefined };
  await expect(verifyCandidate({ ...PAYLOAD, sha: feature.head_sha }, withoutVercel, api)).rejects.toThrow(
    /El CI no corrió para este SHA/,
  );
  await expect(verifyCandidate({ ...PAYLOAD, sha: main.head_sha }, withoutVercel, api)).rejects.toThrow(
    /Falta VERCEL_TOKEN/,
  );
  expect(queriedBranches).toEqual(["main", "main"]);
  expect(jobRuns).toEqual([main.id]);
});

test("selects the newest CI across API pages for an exact preview SHA", async () => {
  const [newer] = recordedCi.featurePage1.workflow_runs;
  if (!newer) throw new Error("Incomplete CI fixture");
  const pages: number[] = [];
  const jobRuns: number[] = [];
  const api: typeof fetch = (input) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.pathname.endsWith("/actions/workflows/ci.yml/runs")) {
      const page = Number(url.searchParams.get("page") ?? "1");
      expect(url.searchParams.get("branch")).toBeNull();
      expect(url.searchParams.get("head_sha")).toBe(newer.head_sha);
      pages.push(page);
      if (page === 2) return Promise.resolve(Response.json(recordedCi.featurePage1));
      url.searchParams.set("page", "2");
      return Promise.resolve(
        Response.json(recordedCi.featurePage2, { headers: { link: "<" + url.href + '>; rel="next"' } }),
      );
    }
    jobRuns.push(Number(url.pathname.split("/").at(-2)));
    return Promise.resolve(Response.json({ jobs: [gateJob()] }));
  };
  const preview = { ...PAYLOAD, environment: "preview", sha: newer.head_sha };
  await expect(verifyCandidate(preview, { ...ENV, VERCEL_TOKEN: undefined }, api)).rejects.toThrow(
    /Falta VERCEL_TOKEN/,
  );
  expect(pages).toEqual([1, 2]);
  expect(jobRuns).toEqual([newer.id]);
});

test("allows the recorded main CI duration plus time for deployment checks", async () => {
  const { GATE_WAIT_MS } = await import("../../tools/deploy-verify.js");
  const [run] = recordedCi.production.workflow_runs;
  if (!run) throw new Error("Incomplete CI fixture");
  const observedMs = Date.parse(run.updated_at) - Date.parse(run.created_at);
  const job = workflow("deploy-verify.yml").jobs?.["verify"];
  const jobTimeout = Number(Object.getOwnPropertyDescriptor(job ?? {}, "timeout-minutes")?.value);
  expect(GATE_WAIT_MS).toBeGreaterThan(observedMs);
  expect(GATE_WAIT_MS).toBe(25 * 60_000);
  expect(jobTimeout * 60_000 - GATE_WAIT_MS).toBeGreaterThanOrEqual(5 * 60_000);
});
