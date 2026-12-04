import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { verifyProductionHeaders } from "./deploy-verify.js";
import type { Env } from "./deploy-verify.js";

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
  targets?: { production?: { url?: string } };
}

function projectRequest(env: Env, project: string, fetcher: typeof fetch) {
  const token = env["VERCEL_TOKEN"];
  const team = env["VERCEL_TEAM_ID"];
  if (!token || !team || !/^[a-z0-9][a-z0-9-]*$/i.test(project)) {
    throw new Error("Missing Vercel project configuration");
  }
  const endpoint = new URL("/v9/projects/" + encodeURIComponent(project), "https://api.vercel.com");
  endpoint.searchParams.set("teamId", team);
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

export async function monitorProduction(env: Env, fetcher: typeof fetch): Promise<void> {
  const request = projectRequest(env, env["PAGAQR_DEMO_VERCEL_PROJECT"] ?? "", fetcher);
  const host = (await request("GET")).targets?.production?.url;
  if (!host || !/^[a-z0-9][a-z0-9-]*\.vercel\.app$/.test(host)) {
    throw new Error("Vercel did not identify an active production deployment");
  }
  const problem = await verifyProductionHeaders(
    new URL("https://" + host),
    env["VERCEL_DEMO_BYPASS_SECRET"],
    fetcher,
  );
  if (problem) throw new Error(problem);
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
