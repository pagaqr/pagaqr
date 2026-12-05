import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { readBoundedBody } from "../packages/pagaqr/src/adapters/http/bounded-body.ts";

/**
 * Runs when Vercel says a deployment is ready, before it is promoted to the production domains.
 * Vercel holds the promotion until the commit status this sets is green: the deployed SHA must have
 * its `ci.yml` gate in green, Vercel itself must confirm which deployment that is, and the deployment
 * must answer like the store it claims to be.
 *
 * The workflow runs this file from the default branch, never from the deployed SHA: the commit
 * being judged does not get to rewrite its judge. The event payload is only a pointer: the URL that
 * is probed is the one Vercel's API returns for that deployment id, after checking its project,
 * commit and target.
 */

export const GATE = "pagaqr-ci-required";
export const CI_WORKFLOW = ".github/workflows/ci.yml";
const NEVER_ORDER = "AAAAAAAAAAAAAAAAAAAAAA";
const SHA = /^[0-9a-f]{40}$/;
const DEPLOYMENT_ID = /^dpl_[A-Za-z0-9]+$/;
/** HSTS for at least a year, as the store sends it; `max-age=0` would switch it off. */
const MIN_HSTS_SECONDS = 31_536_000;
export const GATE_WAIT_MS = 25 * 60_000;
const GATE_POLL_MS = 15_000;
const MAX_CI_RUN_PAGES = 10;
const MAX_PREVIEW_BODY_BYTES = 1024 * 1024;

export type Env = Readonly<Record<string, string | undefined>>;

export interface WorkflowRun {
  readonly id: number;
  readonly path: string;
  readonly head_sha: string;
  readonly head_branch: string | null;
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
export function latestCiRun(
  runs: readonly WorkflowRun[],
  sha: string,
  branch?: string,
): WorkflowRun | undefined {
  return runs
    .filter(
      (run) => run.path === CI_WORKFLOW && run.head_sha === sha && (!branch || run.head_branch === branch),
    )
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
export function projectOf(name: string, vars: Env): Project | undefined {
  if (name === "") return undefined;
  if (vars["PAGAQR_DEMO_VERCEL_PROJECT"] === name) return "demo";
  if (vars["PAGAQR_PROBE_VERCEL_PROJECT"] === name) return "probe";
  return undefined;
}

/** What Vercel's API says about a deployment; the fields this file relies on. */
export interface VercelDeployment {
  readonly url: string;
  readonly name: string;
  readonly target: string | null;
  readonly readyState: string;
  readonly meta?: { readonly githubCommitSha?: string };
}

export interface Payload {
  readonly id: string;
  readonly sha: string;
  readonly url: string;
  readonly environment: string;
  readonly projectName: string;
}

/** The deployment is the one the event names: same project, commit and target, and ready. */
export function identityProblem(payload: Payload, deployment: VercelDeployment): string {
  if (deployment.name !== payload.projectName) return "Vercel atribuye el despliegue a otro proyecto.";
  if (deployment.meta?.githubCommitSha !== payload.sha) return "Vercel atribuye el despliegue a otro commit.";
  // Vercel's target is "production" for Production and null for Preview; any other environment is refused.
  const expected =
    payload.environment === "production"
      ? "production"
      : payload.environment === "preview"
        ? null
        : undefined;
  if (expected === undefined || deployment.target !== expected) {
    return "Vercel atribuye el despliegue a otro ambiente.";
  }
  if (deployment.readyState !== "READY") return "Vercel no da el despliegue por listo.";
  return "";
}

export interface Deployment {
  readonly project: Project | undefined;
  readonly environment: string;
  /** The URL Vercel's API confirmed for this deployment. */
  readonly url: string;
  readonly bypassSecret?: string;
  readonly verifierCredentials?: readonly string[];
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

/**
 * The members of a header list split by `separator`, outside quoted strings (RFC 9110 §5.6.4): a separator
 * inside quotes, or a quote escaped with a backslash, does not end a member.
 */
export function splitList(value: string, separator: "," | ";"): string[] {
  const parts: string[] = [];
  let current = "";
  let quoted = false;
  let escaped = false;
  for (const char of value) {
    if (escaped) escaped = false;
    else if (quoted && char === "\\") escaped = true;
    else if (char === '"') quoted = !quoted;
    else if (char === separator && !quoted) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts.map((part) => part.trim());
}

/** The directives of a list such as Cache-Control, lowercased, never split inside a quoted argument. */
export function directives(value: string): string[] {
  return splitList(value, ",").map((part) => part.toLowerCase());
}

const noStore = header("cache-control", (v) => directives(v).includes("no-store"), "sin no-store");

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

/** The HSTS max-age directive, bare or between matched quotes; zero when it is missing or malformed. */
export function hstsSeconds(value: string): number {
  for (const member of splitList(value, ";")) {
    const match = /^max-age\s*=\s*(?:"(\d+)"|(\d+))$/i.exec(member);
    if (match) return Number(match[1] ?? match[2]);
  }
  return 0;
}

function demoProbes(environment: string): [Probe, ...Probe[]] {
  const preview = environment === "preview";
  const unavailable = all(status(503), noStore, json("error", "unavailable"));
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
    {
      method: "GET",
      path: "/api/pagaqr/cron",
      expect: preview ? unavailable : all(status(401), noStore),
    },
    // In production the SDK must have started (database, key and account checked): an unknown order is a 404.
    // A preview answers 503: its payments are unavailable. That pey credentials are absent there is what
    // `pagaqr-check env` guarantees in the build; the 503 alone cannot tell a missing key from a broken start.
    {
      method: "GET",
      path: `/api/pagaqr/orders/${NEVER_ORDER}/status`,
      expect: preview ? unavailable : all(status(404), noStore, json("error", "order_not_found")),
    },
  ];
}

// The probe answers only on its stable production host and a 404 anywhere else, before any credential is
// read. A candidate is reached by its generated URL, so what it can prove there is that binding; the
// answers on the stable host (405, 401, 401 and the cron's 204) are checked after promotion, by the runbook.
export async function verifyProductionHeaders(base: URL, bypass: string | undefined, fetcher: typeof fetch) {
  const probe = demoProbes("production")[0];
  const response = await fetcher(new URL(probe.path, base), {
    method: "GET",
    headers: bypass ? { "x-vercel-protection-bypass": bypass } : {},
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  try {
    return await probe.expect(response);
  } finally {
    await response.body?.cancel();
  }
}

const PROBE_PROBES: Probe[] = [
  { method: "GET", path: "/api/pey-capture", expect: status(404) },
  { method: "POST", path: "/api/pey-capture", expect: status(404) },
  { method: "GET", path: "/api/capture-purge", expect: status(404) },
];

async function inspectPreviewResponse(
  response: Response,
  credentials: readonly string[],
  signal: AbortSignal,
): Promise<Response | string> {
  const exposed = "la respuesta del preview contiene una credencial del verificador";
  const containsCredential = (value: string) => credentials.some((credential) => value.includes(credential));
  for (const [name, value] of response.headers) {
    if (containsCredential(name) || containsCredential(value)) {
      await response.body?.cancel();
      return exposed;
    }
  }
  const body = await readBoundedBody(response.body, MAX_PREVIEW_BODY_BYTES, signal);
  if (!body.ok) return "no se pudo inspeccionar el cuerpo del preview";
  if (containsCredential(new TextDecoder().decode(body.bytes))) return exposed;
  return new Response(body.bytes.length === 0 ? null : body.bytes, {
    status: response.status,
    headers: response.headers,
  });
}

/** Every difference from the expected surface, one line each; empty when the deployment may be promoted. */
export async function verifyDeployment(deployment: Deployment, fetcher: typeof fetch): Promise<string[]> {
  if (deployment.project === undefined) return ["El proyecto de Vercel no es ni la demo ni la sonda."];
  const preview = deployment.environment === "preview";
  if (!preview && deployment.environment !== "production")
    return ["El ambiente del despliegue no es válido."];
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
  const headers: Record<string, string> = deployment.bypassSecret
    ? { "x-vercel-protection-bypass": deployment.bypassSecret }
    : {};
  const credentials = [deployment.bypassSecret, ...(deployment.verifierCredentials ?? [])].filter(
    (value): value is string => typeof value === "string" && value !== "",
  );
  const failures: string[] = [];
  for (const probe of probes) {
    try {
      const signal = AbortSignal.timeout(15_000);
      const response = await fetcher(new URL(probe.path, base), {
        method: probe.method,
        headers,
        redirect: "manual",
        signal,
      });
      const inspected =
        preview && credentials.length > 0
          ? await inspectPreviewResponse(response, credentials, signal)
          : response;
      const problem = typeof inspected === "string" ? inspected : await probe.expect(inspected);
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

export function finalDescription(environment: string, state: ReturnType<typeof finalState>): string {
  if (state === "failure") return "Ver la corrida";
  return environment === "preview"
    ? "Preview verificado · pagos sin configurar"
    : "Gate en verde y despliegue verificado";
}

/** Each protected project has its own bypass secret, and it only travels to that project's deployment. */
export function bypassSecretFor(project: Project | undefined, env: Env): string | undefined {
  const name =
    project === "demo"
      ? "VERCEL_DEMO_BYPASS_SECRET"
      : project === "probe"
        ? "VERCEL_PROBE_BYPASS_SECRET"
        : undefined;
  const secret = name === undefined ? undefined : env[name];
  return secret ? secret : undefined;
}

export function readPayload(event: unknown): Payload {
  const payload =
    (
      event as {
        client_payload?: {
          id?: string;
          url?: string;
          environment?: string;
          git?: { sha?: string };
          project?: { name?: string };
        };
      }
    ).client_payload ?? {};
  const sha = payload.git?.sha ?? "";
  if (!SHA.test(sha)) throw new Error("El evento no trae un SHA válido del despliegue");
  const id = payload.id ?? "";
  if (!DEPLOYMENT_ID.test(id)) throw new Error("El evento no trae un id válido del despliegue");
  return {
    id,
    sha,
    url: payload.url ?? "",
    environment: payload.environment ?? "",
    projectName: payload.project?.name ?? "",
  };
}

async function getResponse(
  fetcher: typeof fetch,
  url: string,
  token: string,
  what: string,
): Promise<Response> {
  const response = await fetcher(url, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
      ...(url.startsWith("https://api.github.com/") ? { "x-github-api-version": "2022-11-28" } : {}),
    },
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`${what} respondió ${String(response.status)}`);
  return response;
}

async function getJson(fetcher: typeof fetch, url: string, token: string, what: string): Promise<unknown> {
  return (await getResponse(fetcher, url, token, what)).json();
}

async function findCiRun(
  api: string,
  token: string,
  fetcher: typeof fetch,
  sha: string,
  branch: string | undefined,
): Promise<WorkflowRun | undefined> {
  const url = new URL(api + "/actions/workflows/ci.yml/runs");
  url.searchParams.set("head_sha", sha);
  url.searchParams.set("per_page", "100");
  if (branch) url.searchParams.set("branch", branch);
  const runs: WorkflowRun[] = [];
  for (let page = 1; page <= MAX_CI_RUN_PAGES; page++) {
    if (page > 1) url.searchParams.set("page", String(page));
    const response = await getResponse(fetcher, url.href, token, "GitHub");
    const { workflow_runs } = (await response.json()) as { workflow_runs: WorkflowRun[] };
    runs.push(...workflow_runs);
    // Build each request from the scoped endpoint and filters. Use Link only to detect another page.
    if (!response.headers.get("link")?.includes('rel="next"')) return latestCiRun(runs, sha, branch);
  }
  throw new Error("GitHub devolvió más páginas de CI de las que se pueden verificar.");
}

async function requireCiGate(
  payload: Payload,
  env: Env,
  fetcher: typeof fetch,
  retry?: () => Promise<boolean>,
): Promise<void> {
  const repository = env["GITHUB_REPOSITORY"] ?? "";
  const github = env["GH_TOKEN"] ?? "";
  const api = `https://api.github.com/repos/${repository}`;
  const branch = payload.environment === "production" ? "main" : undefined;
  for (;;) {
    const run = await findCiRun(api, github, fetcher, payload.sha, branch);
    if (run?.status === "completed") {
      const { jobs } = (await getJson(
        fetcher,
        `${api}/actions/runs/${String(run.id)}/jobs?filter=latest&per_page=100`,
        github,
        "GitHub",
      )) as { jobs: Job[] };
      const verdict = gateVerdict(run, jobs);
      if (!verdict.ok) throw new Error(verdict.reason);
      return;
    }
    const verdict = gateVerdict(run, []);
    if (verdict.ok) throw new Error("El estado del CI no coincide con su ejecución.");
    if (!retry || !(await retry())) {
      const runReference = run ? ` Corrida ${String(run.id)}.` : "";
      throw new Error(`${verdict.reason} SHA del despliegue: ${payload.sha}.${runReference}`);
    }
  }
}

/** Checks the exact deployment and CI SHA; only an unfinished gate may wait for another observation. */
export async function verifyCandidate(
  payload: Payload,
  env: Env,
  fetcher: typeof fetch,
  retry?: () => Promise<boolean>,
): Promise<void> {
  await requireCiGate(payload, env, fetcher, retry);

  const vercelToken = env["VERCEL_TOKEN"];
  if (!vercelToken) throw new Error("Falta VERCEL_TOKEN: sin él no se puede confirmar qué despliegue es.");
  const team = env["VERCEL_TEAM_ID"] ? `?teamId=${encodeURIComponent(env["VERCEL_TEAM_ID"])}` : "";
  const deployment = (await getJson(
    fetcher,
    `https://api.vercel.com/v13/deployments/${payload.id}${team}`,
    vercelToken,
    "Vercel",
  )) as VercelDeployment;
  const identity = identityProblem(payload, deployment);
  if (identity) throw new Error(identity);

  const project = projectOf(payload.projectName, env);
  const bypassSecret = bypassSecretFor(project, env);
  const failures = await verifyDeployment(
    {
      project,
      environment: payload.environment,
      url: `https://${deployment.url}`,
      ...(bypassSecret ? { bypassSecret } : {}),
      verifierCredentials: [
        vercelToken,
        env["GH_TOKEN"] ?? "",
        env["VERCEL_DEMO_BYPASS_SECRET"] ?? "",
        env["VERCEL_PROBE_BYPASS_SECRET"] ?? "",
      ],
    },
    fetcher,
  );
  if (failures.length > 0) throw new Error(failures.join("\n"));
}

async function setStatus(
  payload: Payload,
  env: Env,
  state: "pending" | "success" | "failure",
  description: string,
) {
  const repository = env["GITHUB_REPOSITORY"] ?? "";
  const response = await fetch(`https://api.github.com/repos/${repository}/statuses/${payload.sha}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env["GH_TOKEN"] ?? ""}`,
      accept: "application/vnd.github+json",
      "content-type": "application/json",
      "x-github-api-version": "2022-11-28",
    },
    body: JSON.stringify({
      state,
      context: statusContext(payload.projectName, payload.environment),
      description: description.slice(0, 140),
      target_url: `${env["GITHUB_SERVER_URL"] ?? ""}/${repository}/actions/runs/${env["GITHUB_RUN_ID"] ?? ""}`,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`GitHub respondió ${String(response.status)} al publicar el estado`);
}

async function main(command: string | undefined): Promise<void> {
  const payload = readPayload(JSON.parse(readFileSync(process.env["GITHUB_EVENT_PATH"] ?? "", "utf8")));
  if (command === "pending")
    return setStatus(payload, process.env, "pending", "Verificando el gate y el despliegue");
  if (command === "verify") {
    console.info(`SHA del despliegue: ${payload.sha}`);
    const deadline = performance.now() + GATE_WAIT_MS;
    await verifyCandidate(payload, process.env, fetch, async () => {
      const remaining = deadline - performance.now();
      if (remaining <= 0) return false;
      await delay(Math.min(GATE_POLL_MS, remaining));
      return true;
    });
    console.info(`Despliegue verificado: ${payload.sha} con el gate en verde y la superficie esperada.`);
    return;
  }
  if (command === "report") {
    const state = finalState(process.env["PAGAQR_VERIFY_OUTCOME"] ?? "");
    return setStatus(payload, process.env, state, finalDescription(payload.environment, state));
  }
  throw new Error("Uso: node tools/deploy-verify.ts pending|verify|report");
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  void main(process.argv[2]).catch((cause: unknown) => {
    console.error(cause instanceof Error ? cause.message : "La verificación del despliegue falló");
    process.exitCode = 1;
  });
}
