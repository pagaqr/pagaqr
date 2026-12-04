import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { verifyProductionHeaders } from "./deploy-verify.ts";
import type { Env } from "./deploy-verify.ts";

interface GitProviderOptions {
  disableRepositoryDispatchEvents?: boolean;
  requireVerifiedCommits?: boolean;
  createDeployments?: string;
  gitCommitStatus?: boolean;
  consolidatedGitCommitStatus?: { enabled?: boolean; propagateFailures?: boolean };
}

interface ProjectSettings {
  name?: string;
  link?: { type?: string; org?: string; repo?: string };
  gitProviderOptions?: GitProviderOptions;
}

function projectConnection(env: Env, project: string) {
  const token = env["VERCEL_TOKEN"];
  const team = env["VERCEL_TEAM_ID"];
  if (!token || !team || !/^[a-z0-9][a-z0-9-]*$/i.test(project)) {
    throw new Error("Missing Vercel project configuration");
  }
  const endpoint = new URL("/v9/projects/" + encodeURIComponent(project), "https://api.vercel.com");
  endpoint.searchParams.set("teamId", team);
  return { endpoint, token };
}

function projectRequest(env: Env, project: string, fetcher: typeof fetch) {
  const { endpoint, token } = projectConnection(env, project);
  return async (method: "GET" | "PATCH", gitProviderOptions?: GitProviderOptions) => {
    const response = await fetcher(endpoint, {
      method,
      signal: AbortSignal.timeout(15_000),
      redirect: "error",
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      ...(method === "PATCH"
        ? {
            body: JSON.stringify({
              gitProviderOptions,
            }),
          }
        : {}),
    });
    if (!response.ok) throw new Error("Vercel project request failed with HTTP " + response.status);
    const value = (await response.json()) as ProjectSettings;
    if (
      value.name !== project ||
      value.link?.type !== "github" ||
      value.link.org !== "pagaqr" ||
      value.link.repo !== "pagaqr"
    ) {
      throw new Error("Vercel returned a project outside the PagaQR GitHub repository");
    }
    return value;
  };
}

export async function enableDispatch(env: Env, project: string, fetcher: typeof fetch): Promise<boolean> {
  const request = projectRequest(env, project, fetcher);
  const options = (await request("GET")).gitProviderOptions;
  if (options?.disableRepositoryDispatchEvents === false) return false;
  await request("PATCH", { ...options, disableRepositoryDispatchEvents: false });
  if ((await request("GET")).gitProviderOptions?.disableRepositoryDispatchEvents !== false) {
    throw new Error("The Vercel deployment event setting did not change");
  }
  return true;
}

interface ProjectDomain {
  readonly name: string;
  readonly verified: boolean;
  readonly gitBranch?: string | null;
  readonly customEnvironmentId?: string | null;
  readonly redirect?: string | null;
}

export async function monitorProduction(env: Env, fetcher: typeof fetch): Promise<void> {
  const project = env["PAGAQR_DEMO_VERCEL_PROJECT"] ?? "";
  await projectRequest(env, project, fetcher)("GET");
  const { endpoint, token } = projectConnection(env, project);
  endpoint.pathname += "/domains";
  const response = await fetcher(endpoint, {
    method: "GET",
    headers: { authorization: "Bearer " + token },
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("Vercel project domains request failed with HTTP " + response.status);
  const result = (await response.json()) as { domains?: ProjectDomain[]; pagination?: { next?: unknown } };
  if (!Array.isArray(result.domains) || result.pagination?.next)
    throw new Error("Incomplete Vercel domain list");
  const domains = result.domains.filter(
    (entry) =>
      entry.verified === true &&
      !entry.gitBranch &&
      !entry.customEnvironmentId &&
      !entry.redirect &&
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,63}$/i.test(entry.name),
  );
  if (domains.length === 0) throw new Error("Vercel did not identify a public production domain");
  for (const domain of domains) {
    const problem = await verifyProductionHeaders(new URL("https://" + domain.name), undefined, fetcher);
    if (problem) throw new Error(problem);
  }
}

async function main(command: string | undefined) {
  const env = process.env;
  if (command === "enable-dispatch") {
    for (const project of [env["PAGAQR_DEMO_VERCEL_PROJECT"], env["PAGAQR_PROBE_VERCEL_PROJECT"]]) {
      if (!project) throw new Error("Missing Vercel project name");
      const changed = await enableDispatch(env, project, fetch);
      console.info(
        project + (changed ? ": deployment events enabled" : ": deployment events already enabled"),
      );
    }
    return;
  }
  if (command === "monitor") {
    await monitorProduction(env, fetch);
    console.info("The active production demo passed the header checks");
    return;
  }
  throw new Error("Use enable-dispatch or monitor");
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  void main(process.argv[2]).catch((cause: unknown) => {
    console.error(
      cause instanceof Error && cause.message.startsWith("Vercel project request failed")
        ? cause.message
        : "Unable to complete the Vercel project operation",
    );
    process.exitCode = 1;
  });
}
