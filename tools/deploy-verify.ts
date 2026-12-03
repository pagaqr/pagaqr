import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Runs when Vercel says a deployment is ready, before it is promoted to the production domains.
 * Vercel holds the promotion until this job is green: the deployed SHA must have the CI gate in
 * green, and the deployment must answer like the store it claims to be.
 */

export const GATE = "pagaqr-ci-required";
const NEVER_ORDER = "AAAAAAAAAAAAAAAAAAAAAA";

export interface CheckRun {
  readonly name: string;
  readonly app: { readonly slug: string } | null;
  readonly status: string;
  readonly conclusion: string | null;
  readonly started_at: string;
}

export type GateVerdict = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** The latest run of the GitHub Actions gate decides; anything but a finished success refuses. */
export function gateVerdict(runs: readonly CheckRun[]): GateVerdict {
  const gates = runs
    .filter((run) => run.name === GATE && run.app?.slug === "github-actions")
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  const latest = gates[0];
  if (!latest) {
    return {
      ok: false,
      reason: `El CI no corrió para este SHA. Córrelo con: gh workflow run ci.yml --ref <rama del SHA>, y vuelve a desplegar.`,
    };
  }
  if (latest.status !== "completed")
    return { ok: false, reason: `El gate ${GATE} de este SHA no ha terminado.` };
  if (latest.conclusion !== "success") {
    return {
      ok: false,
      reason: `El gate ${GATE} de este SHA no está en verde (${latest.conclusion ?? "sin conclusión"}).`,
    };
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
  readonly environment: string;
  readonly url: string;
  readonly bypassSecret?: string;
}

interface Probe {
  readonly method: string;
  readonly path: string;
  /** Empty when the response is what the deployment should answer; else what is wrong. */
  readonly expect: (response: Response) => Promise<string>;
}

const status = (code: number) => (response: Response) =>
  Promise.resolve(
    response.status === code ? "" : `respondió ${String(response.status)}, se esperaba ${String(code)}`,
  );

const all =
  (...checks: ((response: Response) => Promise<string>)[]) =>
  async (response: Response) => {
    for (const check of checks) {
      const problem = await check(response);
      if (problem) return problem;
    }
    return "";
  };

const header = (name: string, ok: (value: string) => boolean, what: string) => (response: Response) =>
  Promise.resolve(ok(response.headers.get(name) ?? "") ? "" : `${name}: ${what}`);

const noStore = header("cache-control", (v) => /\bno-store\b/.test(v), "sin no-store");

const json = (field: string, value: string) => async (response: Response) => {
  try {
    const body = (await response.json()) as Record<string, unknown>;
    return body[field] === value ? "" : `${field} no es ${value}`;
  } catch {
    return "el cuerpo no es JSON";
  }
};

function scriptSrc(policy: string): string {
  return policy.split(";").find((d) => d.trim().startsWith("script-src")) ?? "";
}

function demoProbes(environment: string): Probe[] {
  return [
    {
      method: "GET",
      path: "/",
      expect: all(
        status(200),
        header("content-security-policy", (v) => /'nonce-[^']+'/.test(scriptSrc(v)), "script-src sin nonce"),
        header(
          "content-security-policy",
          (v) => !scriptSrc(v).includes("'unsafe-inline'"),
          "script-src con 'unsafe-inline'",
        ),
        header("x-content-type-options", (v) => v === "nosniff", "falta nosniff"),
        header("referrer-policy", (v) => v === "same-origin", "no es same-origin"),
        header("strict-transport-security", (v) => /max-age=\d+/.test(v), "falta HSTS"),
      ),
    },
    // The development preview of every payment state never exists in a deployment.
    { method: "GET", path: "/vista-de-pago", expect: status(404) },
    {
      method: "PUT",
      path: "/api/pagaqr/charge",
      expect: all(
        status(405),
        header("allow", (v) => v === "POST", "Allow no es POST"),
        noStore,
      ),
    },
    { method: "GET", path: "/api/pagaqr/cron", expect: all(status(401), noStore) },
    // In production the SDK must have started (database, key and account checked): an unknown order is a 404.
    // A preview carries no pey credentials, so its payments stay unavailable.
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

const PROBE_PROBES: Probe[] = [
  {
    method: "GET",
    path: "/api/pey-capture",
    expect: all(
      status(405),
      header("allow", (v) => v === "POST", "Allow no es POST"),
      noStore,
    ),
  },
  { method: "POST", path: "/api/pey-capture", expect: all(status(401), noStore) },
  { method: "GET", path: "/api/capture-purge", expect: all(status(401), noStore) },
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
  const headers: Record<string, string> = deployment.bypassSecret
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

async function readGate(repository: string, sha: string, token: string): Promise<CheckRun[]> {
  const url = `https://api.github.com/repos/${repository}/commits/${sha}/check-runs?check_name=${GATE}&per_page=100`;
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" },
    redirect: "error",
  });
  if (!response.ok) throw new Error(`GitHub respondió ${String(response.status)} al leer el gate`);
  return ((await response.json()) as { check_runs: CheckRun[] }).check_runs;
}

async function main(): Promise<void> {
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
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("El evento no trae el SHA del despliegue");
  const verdict = gateVerdict(
    await readGate(process.env["GITHUB_REPOSITORY"] ?? "", sha, process.env["GH_TOKEN"] ?? ""),
  );
  if (!verdict.ok) throw new Error(verdict.reason);
  const bypassSecret = process.env["VERCEL_AUTOMATION_BYPASS_SECRET"];
  const failures = await verifyDeployment(
    {
      project: projectOf(payload.project?.name ?? "", process.env),
      environment: payload.environment ?? "",
      url: payload.url ?? "",
      ...(bypassSecret ? { bypassSecret } : {}),
    },
    fetch,
  );
  if (failures.length > 0) throw new Error(failures.join("\n"));
  console.info(`Despliegue verificado: ${sha} con el gate en verde y la superficie esperada.`);
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  void main().catch((cause: unknown) => {
    console.error(cause instanceof Error ? cause.message : "La verificación del despliegue falló");
    process.exitCode = 1;
  });
}
