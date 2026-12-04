import { expect, test } from "vitest";
import { releaseGateEvidence } from "../../tools/release-gate.js";

const repo = "pagaqr/pagaqr";
const sha = "a".repeat(40);
const run = (workflow: string, other: Record<string, unknown> = {}) => ({
  path: ".github/workflows/" + workflow,
  id: workflow === "ci.yml" ? 41 : 42,
  head_sha: sha,
  head_branch: "main",
  created_at: "2026-12-03T22:00:00Z",
  status: "completed",
  conclusion: "success",
  ...other,
});

function service(codeql: unknown[]) {
  const fetched: string[] = [];
  const fetcher: typeof fetch = (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    fetched.push(url);
    let response: Response;
    if (url.includes("/workflows/ci.yml/")) response = Response.json({ workflow_runs: [run("ci.yml")] });
    else if (url.includes("/workflows/codeql.yml/")) response = Response.json({ workflow_runs: codeql });
    else if (url.includes("/runs/41/jobs") || url.includes("/runs/42/jobs")) {
      response = Response.json({
        jobs: [
          {
            name: url.includes("/runs/41/jobs") ? "pagaqr-ci-required" : "pagaqr-codeql",
            status: "completed",
            conclusion: "success",
            head_sha: sha,
            html_url: "https://github.com/pagaqr/pagaqr/actions",
          },
        ],
      });
    } else response = new Response(null, { status: 404 });
    return Promise.resolve(response);
  };
  return { fetcher, fetched };
}

test("requires the newest green run of the actual workflow on the release SHA", async () => {
  const confirmed = service([run("codeql.yml")]);
  const results = await releaseGateEvidence(repo, sha, "synthetic-token", confirmed.fetcher);
  expect(results.map(({ workflow, runId }) => [workflow, runId])).toEqual([
    ["ci.yml", 41],
    ["codeql.yml", 42],
  ]);
  expect(
    confirmed.fetched.some((query) =>
      query.includes("/workflows/codeql.yml/runs?branch=main&head_sha=" + sha),
    ),
  ).toBe(true);

  for (const list of [
    [run("other.yml")],
    [run("codeql.yml", { head_branch: "feature" })],
    [run("codeql.yml"), run("codeql.yml", { id: 43, status: "queued", created_at: "2026-12-03T22:01:00Z" })],
  ]) {
    const rejected = service(list);
    await expect(releaseGateEvidence(repo, sha, "synthetic-token", rejected.fetcher)).rejects.toThrow(
      "Latest required workflow is not green: codeql.yml",
    );
    expect(rejected.fetched.some((query) => query.includes("/runs/42/jobs"))).toBe(false);
  }
});
