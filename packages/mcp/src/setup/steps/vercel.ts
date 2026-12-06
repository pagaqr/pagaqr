// The Vercel step, the last one: publishes in Production every variable the earlier steps provided and redeploys the
// latest production deployment so the store reads them. Values never leave the requests; the person only sees names.
import { createHmac } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { canonicalWebhookUrl } from "../../webhook.js";
import type { EnvValue, SetupContext, SetupStep, StepStatus } from "../step.js";

const API = "https://api.vercel.com";
const PROJECT_KEY = "vercel.projectId";
const TEAM_KEY = "vercel.teamId";
const REDEPLOY_KEY = "vercel.redeployId";
const CONFIG_KEY = "vercel.redeployConfig";
const PUBLISHED_KEY = "vercel.publishedId";
const WAIT_MS = 25 * 60_000;
const POLL_MS = 3_000;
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
class WrongDomain extends Error {}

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
    signal: AbortSignal.any([context.signal, AbortSignal.timeout(20_000)]),
    redirect: "error",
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
  if (cause instanceof WrongDomain) {
    return {
      kind: "blocked",
      reason: "El dominio indicado no está verificado para Production en el proyecto elegido.",
      next: "En Vercel abre el proyecto de tu tienda y comprueba su dominio en Settings → Domains.",
    };
  }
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
  return project;
}

function noProject(): StepStatus {
  return {
    kind: "blocked",
    reason: "No encontré ningún proyecto en esa cuenta de Vercel.",
    next: "Publica primero tu tienda en Vercel (tu asistente de IA te puede guiar) y vuelve a correr el asistente.",
  };
}

function eligibleOrigin(domain: Record<string, unknown>, project: Project): string | undefined {
  const name = domain["name"];
  if (
    typeof name !== "string" ||
    domain["projectId"] !== project.id ||
    domain["verified"] !== true ||
    domain["redirect"] ||
    domain["gitBranch"] ||
    domain["customEnvironmentId"]
  )
    return undefined;
  const origin = "https://" + name;
  return canonicalWebhookUrl(origin + "/api/pagaqr/webhooks/pey") ? origin : undefined;
}

async function productionOrigin(context: SetupContext, project: Project): Promise<string> {
  const path = `/v9/projects/${encodeURIComponent(project.id)}/domains`;
  const expected = context.provided().get("PAGAQR_STORE_ORIGIN")?.value;
  if (expected) {
    const host = new URL(expected).hostname;
    try {
      const domain = await call(context, "GET", path + "/" + encodeURIComponent(host));
      if (eligibleOrigin(domain, project) === expected) return expected;
    } catch (cause) {
      if (!(cause instanceof HttpFailure) || cause.status !== 404) throw cause;
    }
  } else {
    const domains = list((await call(context, "GET", path))["domains"]);
    const origin = domains
      .map((domain) => eligibleOrigin(domain, project))
      .find((item) => item !== undefined);
    if (origin) return origin;
  }
  throw new WrongDomain();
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
  const origin = await productionOrigin(context, project);
  context.remember(PROJECT_KEY, project.id);
  context.provide("PAGAQR_STORE_ORIGIN", { value: origin, sensitive: false });
  const provided = [...context.provided()].sort(([a], [b]) => a.localeCompare(b));
  // The saved fingerprint is keyed with the token so it does not disclose or allow guessing a variable.
  const config = createHmac("sha256", await context.secret("VERCEL_TOKEN"))
    .update(JSON.stringify([project.id, provided.map(([key, field]) => [key, field.value, field.sensitive])]))
    .digest("hex");
  const stored = await storedVariables(context, project);
  return { project, origin, provided, config, ...toWrite(new Map(provided), stored) };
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

async function deployment(context: SetupContext, idOrHost: string) {
  try {
    return await call(context, "GET", "/v13/deployments/" + encodeURIComponent(idOrHost));
  } catch (cause) {
    if (cause instanceof HttpFailure && cause.status === 404) return undefined;
    throw cause;
  }
}

async function publishedDeployment(context: SetupContext, projectId: string, host: string) {
  try {
    const alias = await call(context, "GET", "/v4/aliases/" + encodeURIComponent(host));
    if (
      alias["alias"] === host &&
      alias["projectId"] === projectId &&
      !alias["redirect"] &&
      !alias["deletedAt"] &&
      typeof alias["deploymentId"] === "string"
    )
      return alias["deploymentId"];
  } catch (cause) {
    if (!(cause instanceof HttpFailure) || cause.status !== 404) throw cause;
  }
  return undefined;
}

async function publication(context: SetupContext, projectId: string, host: string, id: string) {
  const build = await deployment(context, id);
  if (!build || build["id"] !== id) return "missing";
  if (build["readyState"] === "ERROR" || build["readyState"] === "CANCELED" || build["aliasError"])
    return "failed";
  if (
    build["readyState"] === "READY" &&
    build["aliasAssigned"] === true &&
    (build["readySubstate"] === undefined || build["readySubstate"] === "PROMOTED") &&
    (await publishedDeployment(context, projectId, host)) === id
  )
    return "published";
  return "waiting";
}

function published(origin: string): StepStatus {
  return { kind: "done", summary: `Tu tienda ya está publicada con sus datos de cobro en ${origin}` };
}

async function previousPublication(context: SetupContext, projectId: string, host: string, id: string) {
  const state = await publication(context, projectId, host, id);
  return state === "waiting" && context.recall(PUBLISHED_KEY) === id ? "superseded" : state;
}

type Pause = (signal: AbortSignal) => Promise<void>;

async function waitForPublication(
  context: SetupContext,
  projectId: string,
  origin: string,
  id: string,
  pause: Pause,
): Promise<StepStatus> {
  const host = new URL(origin).hostname;
  const deadline = Date.now() + WAIT_MS;
  do {
    const status = await publication(context, projectId, host, id);
    if (status === "published") {
      context.remember(PUBLISHED_KEY, id);
      return published(origin);
    }
    if (status === "failed") {
      return {
        kind: "blocked",
        reason: "Vercel no pudo publicar el nuevo despliegue.",
        next: "Revisa el despliegue en Vercel y vuelve a correr el asistente.",
      };
    }
    await pause(context.signal);
  } while (Date.now() < deadline);
  return {
    kind: "blocked",
    reason: "Vercel todavía no publicó el nuevo despliegue en el dominio de tu tienda.",
    next: "Revisa el estado en Vercel. Vuelve a correr el asistente para continuar la verificación.",
  };
}

export function createVercelStep(
  pause: Pause = (signal) => setTimeout(POLL_MS, undefined, { signal }),
): SetupStep {
  return {
    id: "vercel",
    title: "Publicar los datos de cobro en tu tienda de Vercel",

    async inspect(context) {
      try {
        const { project, origin, config, create, update } = await survey(context);
        const previous = context.recall(REDEPLOY_KEY);
        if (previous && context.recall(CONFIG_KEY) === config && create.length === 0) {
          const status = await previousPublication(context, project.id, new URL(origin).hostname, previous);
          if (status === "published") {
            context.remember(PUBLISHED_KEY, previous);
            return published(origin);
          }
          if (status === "waiting")
            return {
              kind: "pending",
              changes: ["Esperar a que Vercel publique el despliegue en el dominio confirmado"],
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
        const { project, origin, provided, config, create, update } = await survey(context);
        const host = new URL(origin).hostname;
        const previous = context.recall(REDEPLOY_KEY);
        if (previous) {
          const state = await previousPublication(context, project.id, host, previous);
          const sameConfig = context.recall(CONFIG_KEY) === config && create.length === 0;
          if (sameConfig && state === "published") {
            context.remember(PUBLISHED_KEY, previous);
            return published(origin);
          }
          if (sameConfig && state === "waiting")
            return waitForPublication(context, project.id, origin, previous, pause);
          if (state === "waiting")
            return {
              kind: "blocked",
              reason: "Vercel está publicando una configuración anterior.",
              next: "Espera a que termine su despliegue antes de aplicar cambios adicionales.",
            };
        }
        const source = await publishedDeployment(context, project.id, host);
        if (!source) {
          return {
            kind: "blocked",
            reason: `Tu proyecto ${project.name} todavía no tiene una versión publicada en el dominio confirmado.`,
            next: "Publica la tienda una vez en Vercel y vuelve a correr el asistente.",
          };
        }
        const names = new Set([...create, ...update]);
        const variables = provided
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
        const result = await call(context, "POST", "/v13/deployments", {
          name: project.name,
          deploymentId: source,
          target: "production",
        });
        const id = result["id"];
        if (typeof id !== "string" || !/^dpl_[A-Za-z0-9_-]+$/.test(id) || id === source)
          throw new Error("Vercel did not return a new deployment ID");
        context.remember(REDEPLOY_KEY, id);
        context.remember(CONFIG_KEY, config);
        return waitForPublication(context, project.id, origin, id, pause);
      } catch (cause) {
        if (cause instanceof NoProject) return noProject();
        return failure(cause);
      }
    },
  };
}

export const vercelStep = createVercelStep();
