import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Runs when Vercel says a deployment is ready, before it is promoted to the production domains.
 * Vercel holds the promotion until the commit status this sets is green: the deployed SHA must have
 * its `ci.yml` gate in green, and the deployment must answer like the store it claims to be.
 *
 * The workflow runs this file from the default branch, never from the deployed SHA: the commit
 * being judged does not get to rewrite its judge. The SHA is only data.
 */

export const GATE = "pagaqr-ci-required";
export const CI_WORKFLOW = ".github/workflows/ci.yml";
const NEVER_ORDER = "AAAAAAAAAAAAAAAAAAAAAA";
const SHA = /^[0-9a-f]{40}$/;
/** HSTS for at least a year, as the store sends it; `max-age=0` would switch it off. */
const MIN_HSTS_SECONDS = 31_536_000;

export interface WorkflowRun {
  readonly id: number;
  readonly path: string;
  readonly head_sha: string;
  readonly created_at: string;
  readonly status: string;
  readonly conclusion: string | null;
}

export interface Job {
  readonly name: string;
  readonly status: string;
  readonly conclusion: string | null;
}

/** The latest `ci.yml` run of exactly this SHA: by creation, and by id when two share a second. */
export function latestCiRun(runs: readonly WorkflowRun[], sha: string): WorkflowRun | undefined {
  return runs
    .filter((run) => run.path === CI_WORKFLOW && run.head_sha === sha)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id)[0];
}

export type GateVerdict = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** Only a finished latest run whose gate job succeeded lets a deployment through. */
export function gateVerdict(run: WorkflowRun | undefined, jobs: readonly Job[]): GateVerdict {
  if (!run) {
    return {
      ok: false,
      reason:
        "El CI no corrió para este SHA. Córrelo con: gh workflow run ci.yml --ref <rama del SHA>, y vuelve a desplegar.",
    };
  }
  if (run.status !== "completed")
    return { ok: false, reason: "La última corrida del CI de este SHA no ha terminado." };
  const gate = jobs.find((job) => job.name === GATE);
  if (!gate || gate.status !== "completed" || gate.conclusion !== "success") {
    return { ok: false, reason: `El gate ${GATE} de la última corrida del CI de este SHA no está en verde.` };
  }
  return { ok: true };
}

export type Project = "demo" | "probe";

/** A deployment belongs to the demo or the probe only by the names the repository declares. */
export function projectOf(
  name: string,
  vars: Readonly<Record<string, string | undefined>>,
): Project | undefined {
  if (name === "") return undefined;
  if (vars["PAGAQR_DEMO_VERCEL_PROJECT"] === name) return "demo";
  if (vars["PAGAQR_PROBE_VERCEL_PROJECT"] === name) return "probe";
  return undefined;
}

export interface Deployment {
  readonly project: Project | undefined;
  /** The Vercel project name, which a generated deployment URL starts with. */
  readonly projectName: string;
  readonly environment: string;
  readonly url: string;
  readonly bypassSecret?: string;
}

/** The bypass secret only travels to a URL Vercel generated for this very project. */
export function ownsUrl(projectName: string, url: URL): boolean {
  return (
    projectName !== "" &&
    url.protocol === "https:" &&
    url.hostname.endsWith(".vercel.app") &&
    url.hostname.startsWith(`${projectName.toLowerCase()}-`)
  );
}

type Check = (response: Response) => Promise<string>;

interface Probe {
  readonly method: string;
  readonly path: string;
  /** Empty when the response is what the deployment should answer; else what is wrong. */
  readonly expect: Check;
}

const status =
  (code: number): Check =>
  (response) =>
    Promise.resolve(
      response.status === code ? "" : `respondió ${String(response.status)}, se esperaba ${String(code)}`,
    );

const all =
  (...checks: Check[]): Check =>
  async (response) => {
    for (const check of checks) {
      const problem = await check(response);
      if (problem) return problem;
    }
    return "";
  };

const header =
  (name: string, ok: (value: string) => boolean, what: string): Check =>
  (response) =>
    Promise.resolve(ok(response.headers.get(name) ?? "") ? "" : `${name}: ${what}`);

/** The exact directive of a list such as Cache-Control, never a token that merely contains it. */
const hasToken = (value: string, token: string) =>
  value
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .includes(token);

const noStore = header("cache-control", (v) => hasToken(v, "no-store"), "sin no-store");

const json =
  (field: string, value: string): Check =>
  async (response) => {
    try {
      const body = (await response.json()) as Record<string, unknown>;
      return body[field] === value ? "" : `${field} no es ${value}`;
    } catch {
      return "el cuerpo no es JSON";
    }
  };

/** The sources of one CSP directive by its exact name: `script-src-elem` is not `script-src`. */
export function directive(policy: string, name: string): string[] | undefined {
  for (const part of policy.split(";")) {
    const [directiveName, ...sources] = part.trim().split(/\s+/);
    if (directiveName?.toLowerCase() === name) return sources;
  }
  return undefined;
}

export function hstsSeconds(value: string): number {
  const match = /(?:^|;)\s*max-age\s*=\s*"?(\d+)"?\s*(?:;|$)/i.exec(value);
  return match ? Number(match[1]) : 0;
}

function demoProbes(environment: string): Probe[] {
  return [
    {
      method: "GET",
      path: "/",
      expect: all(
        status(200),
        header(
          "content-security-policy",
          (v) => (directive(v, "script-src") ?? []).some((s) => /^'nonce-[^']+'$/.test(s)),
          "script-src sin nonce",
        ),
        header(
          "content-security-policy",
          (v) => !(directive(v, "script-src") ?? ["'unsafe-inline'"]).includes("'unsafe-inline'"),
          "script-src ausente o con 'unsafe-inline'",
        ),
        header("x-content-type-options", (v) => v.trim().toLowerCase() === "nosniff", "falta nosniff"),
        header("referrer-policy", (v) => v.trim().toLowerCase() === "same-origin", "no es same-origin"),
        header(
          "strict-transport-security",
          (v) => hstsSeconds(v) >= MIN_HSTS_SECONDS,
          "HSTS ausente o de menos de un año",
        ),
      ),
    },
    // The development preview of every payment state never exists in a deployment.
    { method: "GET", path: "/vista-de-pago", expect: status(404) },
    {
      method: "PUT",
      path: "/api/pagaqr/charge",
      expect: all(
        status(405),
        header("allow", (v) => v.trim() === "POST", "Allow no es POST"),
        noStore,
      ),
    },
    { method: "GET", path: "/api/pagaqr/cron", expect: all(status(401), noStore) },
    // In production the SDK must have started (database, key and account checked): an unknown order is a 404.
    // A preview answers 503: its payments are unavailable. That pey credentials are absent there is what
    // `pagaqr-check env` guarantees in the build; the 503 alone cannot tell a missing key from a broken start.
    {
      method: "GET",
      path: `/api/pagaqr/orders/${NEVER_ORDER}/status`,
      expect:
        environment === "production"
          ? all(status(404), noStore, json("error", "order_not_found"))
          : all(status(503), noStore, json("error", "unavailable")),
    },
  ];
}

// The probe answers only on its stable production host and a 404 anywhere else, before any credential is
// read. A candidate is reached by its generated URL, so what it can prove there is that binding; the
// answers on the stable host (405, 401, 401 and the cron's 204) are checked after promotion, by the runbook.
const PROBE_PROBES: Probe[] = [
  { method: "GET", path: "/api/pey-capture", expect: status(404) },
  { method: "POST", path: "/api/pey-capture", expect: status(404) },
  { method: "GET", path: "/api/capture-purge", expect: status(404) },
];

/** Every difference from the expected surface, one line each; empty when the deployment may be promoted. */
export async function verifyDeployment(deployment: Deployment, fetcher: typeof fetch): Promise<string[]> {
  if (deployment.project === undefined) return ["El proyecto de Vercel no es ni la demo ni la sonda."];
  let base: URL;
  try {
    base = new URL(deployment.url);
  } catch {
    return ["La URL del despliegue no es válida."];
  }
  if (base.protocol !== "https:") return ["La URL del despliegue no es HTTPS."];
  if (deployment.project === "probe" && deployment.environment !== "production") {
    return ["La sonda solo se despliega en production."];
  }
  const probes = deployment.project === "demo" ? demoProbes(deployment.environment) : PROBE_PROBES;
  const headers: Record<string, string> =
    deployment.bypassSecret && ownsUrl(deployment.projectName, base)
      ? { "x-vercel-protection-bypass": deployment.bypassSecret }
      : {};
  const failures: string[] = [];
  for (const probe of probes) {
    try {
      const response = await fetcher(new URL(probe.path, base), {
        method: probe.method,
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
      });
      const problem = await probe.expect(response);
      if (problem) failures.push(`${probe.method} ${probe.path}: ${problem}`);
    } catch {
      failures.push(`${probe.method} ${probe.path}: la petición no se completó`);
    }
  }
  return failures;
}

/** The commit status Vercel's Deployment Checks require, one per project and environment. */
export function statusContext(projectName: string, environment: string): string {
  return `pagaqr-deploy-verify (${projectName || "desconocido"} - ${environment || "desconocido"})`;
}

/** Green only when the verification step itself finished in success: cancelled or skipped is red. */
export function finalState(outcome: string): "success" | "failure" {
  return outcome === "success" ? "success" : "failure";
}

interface Payload {
  readonly sha: string;
  readonly url: string;
  readonly environment: string;
  readonly projectName: string;
}

function readPayload(): Payload {
  const event = JSON.parse(readFileSync(process.env["GITHUB_EVENT_PATH"] ?? "", "utf8")) as {
    client_payload?: {
      url?: string;
      environment?: string;
      git?: { sha?: string };
      project?: { name?: string };
    };
  };
  const payload = event.client_payload ?? {};
  const sha = payload.git?.sha ?? "";
  if (!SHA.test(sha)) throw new Error("El evento no trae un SHA válido del despliegue");
  return {
    sha,
    url: payload.url ?? "",
    environment: payload.environment ?? "",
    projectName: payload.project?.name ?? "",
  };
}

async function github(path: string, init: RequestInit = {}): Promise<unknown> {
  const response = await fetch(
    `https://api.github.com/repos/${process.env["GITHUB_REPOSITORY"] ?? ""}${path}`,
    {
      ...init,
      headers: {
        authorization: `Bearer ${process.env["GH_TOKEN"] ?? ""}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
      redirect: "error",
    },
  );
  if (!response.ok)
    throw new Error(`GitHub respondió ${String(response.status)} en ${path.split("?")[0] ?? ""}`);
  return response.json();
}

async function setStatus(payload: Payload, state: "pending" | "success" | "failure", description: string) {
  const runUrl = `${process.env["GITHUB_SERVER_URL"] ?? ""}/${process.env["GITHUB_REPOSITORY"] ?? ""}/actions/runs/${process.env["GITHUB_RUN_ID"] ?? ""}`;
  await github(`/statuses/${payload.sha}`, {
    method: "POST",
    body: JSON.stringify({
      state,
      context: statusContext(payload.projectName, payload.environment),
      description: description.slice(0, 140),
      target_url: runUrl,
    }),
  });
}

async function verify(payload: Payload): Promise<void> {
  const runs = (await github(`/actions/workflows/ci.yml/runs?head_sha=${payload.sha}&per_page=100`)) as {
    workflow_runs: WorkflowRun[];
  };
  const run = latestCiRun(runs.workflow_runs, payload.sha);
  const jobs = run
    ? ((await github(`/actions/runs/${String(run.id)}/jobs?filter=latest&per_page=100`)) as { jobs: Job[] })
        .jobs
    : [];
  const verdict = gateVerdict(run, jobs);
  if (!verdict.ok) throw new Error(verdict.reason);
  const bypassSecret = process.env["VERCEL_AUTOMATION_BYPASS_SECRET"];
  const failures = await verifyDeployment(
    {
      project: projectOf(payload.projectName, process.env),
      projectName: payload.projectName,
      environment: payload.environment,
      url: payload.url,
      ...(bypassSecret ? { bypassSecret } : {}),
    },
    fetch,
  );
  if (failures.length > 0) throw new Error(failures.join("\n"));
  console.info(`Despliegue verificado: ${payload.sha} con el gate en verde y la superficie esperada.`);
}

async function main(command: string | undefined): Promise<void> {
  const payload = readPayload();
  if (command === "pending") return setStatus(payload, "pending", "Verificando el gate y el despliegue");
  if (command === "verify") return verify(payload);
  if (command === "report") {
    const state = finalState(process.env["PAGAQR_VERIFY_OUTCOME"] ?? "");
    return setStatus(
      payload,
      state,
      state === "success" ? "Gate en verde y despliegue verificado" : "Ver la corrida",
    );
  }
  throw new Error("Uso: node tools/deploy-verify.ts pending|verify|report");
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  void main(process.argv[2]).catch((cause: unknown) => {
    console.error(cause instanceof Error ? cause.message : "La verificación del despliegue falló");
    process.exitCode = 1;
  });
}
