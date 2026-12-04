import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED = [
  { workflow: "ci.yml", job: "pagaqr-ci-required" },
  { workflow: "codeql.yml", job: "pagaqr-codeql" },
] as const;

interface Run {
  readonly id: number;
  readonly path: string;
  readonly head_sha: string;
  readonly head_branch: string;
  readonly created_at: string;
  readonly status: string;
  readonly conclusion: string | null;
}

interface Job {
  readonly name: string;
  readonly head_sha: string;
  readonly status: string;
  readonly conclusion: string | null;
  readonly html_url: string;
}

type Fetcher = typeof fetch;

export async function releaseGateEvidence(repository: string, sha: string, token: string, fetcher: Fetcher) {
  if (!/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(repository) || !/^[a-f0-9]{40}$/.test(sha) || !token) {
    throw new Error("Invalid release gate configuration");
  }
  const api = "https://api.github.com/repos/" + repository + "/actions";
  async function read<T>(endpoint: string): Promise<T> {
    const response = await fetcher(api + endpoint, {
      headers: { authorization: "Bearer " + token, accept: "application/vnd.github+json" },
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error("GitHub Actions query failed with HTTP " + response.status);
    return (await response.json()) as T;
  }

  return Promise.all(
    REQUIRED.map(async ({ workflow, job }) => {
      const { workflow_runs } = await read<{ workflow_runs: Run[] }>(
        "/workflows/" + workflow + "/runs?branch=main&head_sha=" + sha + "&per_page=100",
      );
      const latest = workflow_runs
        .filter(
          (run) =>
            run.path === ".github/workflows/" + workflow &&
            run.head_sha === sha &&
            run.head_branch === "main",
        )
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id)[0];
      if (!latest || latest.status !== "completed" || latest.conclusion !== "success") {
        throw new Error("Latest required workflow is not green: " + workflow);
      }
      const { jobs } = await read<{ jobs: Job[] }>(
        "/runs/" + String(latest.id) + "/jobs?filter=latest&per_page=100",
      );
      const matching = jobs.filter((candidate) => candidate.name === job);
      const [current] = matching;
      if (
        matching.length !== 1 ||
        current?.head_sha !== sha ||
        current.status !== "completed" ||
        current.conclusion !== "success"
      ) {
        throw new Error("Required workflow job is not green: " + job);
      }
      return {
        workflow,
        runId: latest.id,
        name: current.name,
        head_sha: current.head_sha,
        conclusion: current.conclusion,
        details_url: current.html_url,
      };
    }),
  );
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const env = process.env;
  void releaseGateEvidence(
    env["GITHUB_REPOSITORY"] ?? "",
    env["GITHUB_SHA"] ?? "",
    env["GH_TOKEN"] ?? "",
    fetch,
  )
    .then((evidence) => console.info(JSON.stringify(evidence)))
    .catch((cause: unknown) => {
      console.error(cause instanceof Error ? cause.message : "Release gate verification failed");
      process.exitCode = 1;
    });
}
