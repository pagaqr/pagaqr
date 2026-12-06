// The Vercel step, the last one: publishes in Production every variable the earlier steps provided and redeploys the
// latest production deployment so the store reads them. Values never leave the requests; the person only sees names.
import type { EnvValue, SetupContext, SetupStep, StepStatus } from "../step.js";

const API = "https://api.vercel.com";
const PROJECT_KEY = "vercel.projectId";
const TEAM_KEY = "vercel.teamId";
const ORIGIN_KEY = "vercel.origin";
const REDEPLOY_KEY = "vercel.redeployId";
const PERSONAL = "Mi cuenta personal";

interface Project {
  readonly id: string;
  readonly name: string;
}

interface StoredVariable {
  readonly type: string;
  readonly value?: string;
}

class HttpFailure extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

/** The account has no project yet: the store must be published once before this step. */
class NoProject extends Error {}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function list(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(record) : [];
}

function send(context: SetupContext): SetupContext["fetch"] {
  return context["fetch"];
}

function withTeam(path: string, teamId: string | undefined): string {
  if (!teamId) return `${API}${path}`;
  return `${API}${path}${path.includes("?") ? "&" : "?"}teamId=${encodeURIComponent(teamId)}`;
}

async function call(
  context: SetupContext,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
): Promise<Record<string, unknown>> {
  const response = await send(context)(withTeam(path, context.recall(TEAM_KEY)), {
    method,
    headers: {
      authorization: `Bearer ${await context.secret("VERCEL_TOKEN")}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: context.signal,
  });
  if (response.status < 200 || response.status > 299) throw new HttpFailure(response.status);
  try {
    return record(await response.json());
  } catch {
    return {};
  }
}

/** Only the status code reaches the person: Vercel's error bodies may echo what was sent. */
function failure(cause: unknown): StepStatus {
  if (!(cause instanceof HttpFailure)) throw cause;
  if (cause.status === 401) {
    return {
      kind: "blocked",
      reason:
        "Vercel no aceptó el token (respuesta 401). Puede que haya vencido o que lo hayas copiado incompleto.",
      next: "Crea un token nuevo en vercel.com/account/settings/tokens y vuelve a correr el asistente.",
    };
  }
  if (cause.status === 403) {
    return {
      kind: "blocked",
      reason: "El token de Vercel no tiene permiso sobre este proyecto (respuesta 403).",
      next: "En vercel.com/account/settings/tokens crea un token nuevo y, en «Scope», elige solo el equipo donde está tu tienda, con una fecha de vencimiento corta. Vuelve a correr el asistente con ese token.",
    };
  }
  return {
    kind: "blocked",
    reason: `Vercel no respondió como se esperaba (respuesta ${cause.status}).`,
    next: "Espera unos minutos y vuelve a correr el asistente.",
  };
}

/** Picks the team and project with the person the first time; later runs reuse what was remembered. */
async function chooseProject(context: SetupContext): Promise<Project> {
  const remembered = context.recall(PROJECT_KEY);
  if (remembered) {
    const project = await call(context, "GET", `/v9/projects/${encodeURIComponent(remembered)}`);
    return { id: remembered, name: typeof project["name"] === "string" ? project["name"] : remembered };
  }
  const teams = list((await call(context, "GET", "/v2/teams"))["teams"]).filter(
    (team) => typeof team["id"] === "string" && typeof team["name"] === "string",
  );
  if (teams.length > 0 && !context.recall(TEAM_KEY)) {
    const names = teams.map((team) => team["name"] as string);
    const choice = await context.ask("¿En qué cuenta de Vercel está tu tienda?", [PERSONAL, ...names]);
    const team = teams.find((candidate) => candidate["name"] === choice);
    if (team) context.remember(TEAM_KEY, team["id"] as string);
  }
  const projects = list((await call(context, "GET", "/v10/projects?limit=100"))["projects"])
    .filter((project) => typeof project["id"] === "string" && typeof project["name"] === "string")
    .map((project) => ({ id: project["id"] as string, name: project["name"] as string }));
  const first = projects[0];
  if (!first) throw new NoProject();
  const name =
    projects.length === 1
      ? first.name
      : await context.ask(
          "¿Cuál de estos proyectos de Vercel es tu tienda?",
          projects.map((project) => project.name),
        );
  const project = projects.find((candidate) => candidate.name === name) ?? first;
  context.remember(PROJECT_KEY, project.id);
  return project;
}

function noProject(): StepStatus {
  return {
    kind: "blocked",
    reason: "No encontré ningún proyecto en esa cuenta de Vercel.",
    next: "Publica primero tu tienda en Vercel (tu asistente de IA te puede guiar) y vuelve a correr el asistente.",
  };
}

/** The production origin: the first verified domain that serves the production branch itself. */
async function productionOrigin(context: SetupContext, project: Project): Promise<string | undefined> {
  const domains = list(
    (await call(context, "GET", `/v9/projects/${encodeURIComponent(project.id)}/domains?production=true`))[
      "domains"
    ],
  );
  const domain = domains.find(
    (candidate) =>
      typeof candidate["name"] === "string" &&
      candidate["verified"] !== false &&
      !candidate["redirect"] &&
      !candidate["gitBranch"],
  );
  return domain ? `https://${domain["name"] as string}` : undefined;
}

async function storedVariables(
  context: SetupContext,
  project: Project,
): Promise<Map<string, StoredVariable>> {
  const envs = list(
    (await call(context, "GET", `/v10/projects/${encodeURIComponent(project.id)}/env`))["envs"],
  );
  const stored = new Map<string, StoredVariable>();
  for (const env of envs) {
    const target = env["target"];
    const inProduction = Array.isArray(target) ? target.includes("production") : target === "production";
    if (!inProduction || typeof env["key"] !== "string") continue;
    stored.set(env["key"], {
      type: typeof env["type"] === "string" ? env["type"] : "encrypted",
      ...(typeof env["value"] === "string" && env["type"] === "plain" ? { value: env["value"] } : {}),
    });
  }
  return stored;
}

/** Names to write: new ones, sensitive ones (Vercel never shows them back) and plain ones whose value changed. */
function toWrite(
  provided: ReadonlyMap<string, EnvValue>,
  stored: ReadonlyMap<string, StoredVariable>,
): { readonly create: string[]; readonly update: string[] } {
  const create: string[] = [];
  const update: string[] = [];
  for (const [name, wanted] of [...provided].sort(([a], [b]) => a.localeCompare(b))) {
    const current = stored.get(name);
    if (!current) create.push(name);
    else if (wanted.sensitive || current.value === undefined || current.value !== wanted.value)
      update.push(name);
  }
  return { create, update };
}

async function survey(context: SetupContext) {
  const project = await chooseProject(context);
  if (!context.provided().has("PAGAQR_STORE_ORIGIN")) {
    const origin = context.recall(ORIGIN_KEY) ?? (await productionOrigin(context, project));
    if (origin) {
      context.remember(ORIGIN_KEY, origin);
      context.provide("PAGAQR_STORE_ORIGIN", { value: origin, sensitive: false });
    }
  }
  const stored = await storedVariables(context, project);
  return { project, ...toWrite(context.provided(), stored) };
}

function pendingOf(create: readonly string[], update: readonly string[], project: Project): StepStatus {
  return {
    kind: "pending",
    changes: [
      ...create.map((name) => `Agregar ${name} a tu proyecto ${project.name} en Vercel`),
      ...update.map((name) => `Actualizar ${name} en tu proyecto ${project.name} en Vercel`),
      `Volver a publicar ${project.name} para que use los datos nuevos`,
    ],
  };
}

export const vercelStep: SetupStep = {
  id: "vercel",
  title: "Publicar los datos de cobro en tu tienda de Vercel",

  async inspect(context) {
    try {
      const { project, create, update } = await survey(context);
      if (create.length === 0 && update.length === 0) {
        return {
          kind: "done",
          summary: `Tu tienda ${project.name} en Vercel ya tiene todos sus datos de cobro.`,
        };
      }
      return pendingOf(create, update, project);
    } catch (cause) {
      if (cause instanceof NoProject) return noProject();
      return failure(cause);
    }
  },

  async apply(context) {
    try {
      const { project, create, update } = await survey(context);
      const names = new Set([...create, ...update]);
      const variables = [...context.provided()]
        .filter(([name]) => names.has(name))
        .map(([key, { value, sensitive }]) => ({
          key,
          value,
          type: sensitive ? "sensitive" : "encrypted",
          target: ["production"],
        }));
      if (variables.length > 0) {
        await call(
          context,
          "POST",
          `/v10/projects/${encodeURIComponent(project.id)}/env?upsert=true`,
          variables,
        );
      }
      const deployments = list(
        (
          await call(
            context,
            "GET",
            `/v6/deployments?projectId=${encodeURIComponent(project.id)}&target=production&state=READY&limit=1`,
          )
        )["deployments"],
      );
      const latest = deployments[0]?.["uid"];
      if (typeof latest !== "string") {
        return {
          kind: "blocked",
          reason: `Tu proyecto ${project.name} todavía no tiene una versión publicada en producción.`,
          next: "Publica la tienda una vez en Vercel y vuelve a correr el asistente.",
        };
      }
      // A rerun right after a redeploy finds that redeploy as the latest one and does not publish a third time.
      if (latest !== context.recall(REDEPLOY_KEY)) {
        const deployment = await call(context, "POST", "/v13/deployments", {
          name: project.name,
          deploymentId: latest,
          target: "production",
        });
        const id = deployment["id"];
        if (typeof id === "string") context.remember(REDEPLOY_KEY, id);
      }
      const origin = context.provided().get("PAGAQR_STORE_ORIGIN")?.value;
      return {
        kind: "done",
        summary: origin
          ? `Tu tienda está publicándose con sus datos de cobro en ${origin}`
          : `Tu tienda ${project.name} está publicándose con sus datos de cobro.`,
      };
    } catch (cause) {
      if (cause instanceof NoProject) return noProject();
      return failure(cause);
    }
  },
};
