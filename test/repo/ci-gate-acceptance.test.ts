import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";

interface Job {
  name?: string;
  if?: string;
  needs?: string[];
  steps?: { run?: string; env?: Record<string, string> }[];
  outputs?: Record<string, string>;
}

const DIR = join(import.meta.dirname, "..", "..", ".github", "workflows");

function providesSecrets(value: unknown): boolean {
  if (typeof value === "string") {
    return /\$\{\{(?:(?!\}\})[\s\S])*?\bsecrets\b/i.test(value);
  }
  if (Array.isArray(value)) return value.some(providesSecrets);
  if (value === null || typeof value !== "object") return false;
  return Object.entries(value).some(
    ([key, entry]) => key.toLowerCase() === "secrets" || providesSecrets(entry),
  );
}

test("requires the verified SHA through one independent CI gate", () => {
  const files = readdirSync(DIR).filter((path) => /\.ya?ml$/.test(path));
  const workflows = files.map(
    (path) =>
      parse(readFileSync(join(DIR, path), "utf8")) as {
        name?: string;
        jobs: Record<string, Job>;
        on: string | string[] | Record<string, unknown>;
      },
  );
  const names = workflows.flatMap(({ jobs }) => Object.entries(jobs).map(([id, job]) => job.name ?? id));
  expect(names.filter((name) => name === "pagaqr-ci-required")).toHaveLength(1);
  expect(new Set(names).size).toBe(names.length);
  const ci = workflows.find(({ name }) => name === "ci");
  expect(Object.keys(ci?.on ?? {})).toEqual(expect.arrayContaining(["push", "pull_request"]));
  const required = ci?.jobs["required"];
  expect(required?.if).toBe("${{ always() }}");
  expect(required?.needs?.slice().sort()).toEqual([
    "arquitectura",
    "browser",
    "compose-browser",
    "contract",
    "lint",
    "secret-scan",
    "test",
    "typecheck",
  ]);
  const verify = required?.steps?.find(({ run }) => run === "node tools/ci-required.ts verify");
  expect(verify?.env?.["PAGAQR_CI_NEEDS"]).toBe("${{ toJSON(needs) }}");
  expect(ci?.jobs["test"]?.outputs?.["evidence"]).toBe("${{ steps.evidence.outputs.evidence }}");
  expect(ci?.jobs["browser"]?.outputs?.["evidence"]).toBe("${{ steps.evidence.outputs.evidence }}");
  for (const [index, workflow] of workflows.entries()) {
    const { on } = workflow;
    const triggers = typeof on === "string" ? [on] : Array.isArray(on) ? on : Object.keys(on);
    expect(triggers, workflow.name).not.toContain("workflow_run");
    expect(triggers, workflow.name).not.toContain("pull_request_target");
    if (files[index] === "deploy-verify.yml") {
      expectDefaultBranchOnly(workflow, {
        repository_dispatch: { types: ["vercel.deployment.ready", "pagaqr.vercel.configure"] },
      });
    } else if (files[index] === "production-monitor.yml") {
      expectDefaultBranchOnly(workflow, {
        schedule: [{ cron: "17 */6 * * *" }],
        repository_dispatch: { types: ["pagaqr.production.monitor"] },
      });
    } else if (files[index] !== "pey-contract.yml")
      expect(providesSecrets(workflow), workflow.name).toBe(false);
  }
});

/**
 * deploy-verify reads Vercel with a token, so it may hold secrets only while no branch's code can run with
 * them: a repository_dispatch runs the default branch's workflow, and its checkout must stay there.
 */
function expectDefaultBranchOnly(workflow: { on: unknown; jobs: Record<string, Job> }, expected: unknown) {
  expect(workflow.on).toEqual(expected);
  for (const job of Object.values(workflow.jobs)) {
    for (const step of (job.steps ?? []) as { uses?: string; with?: Record<string, unknown> }[]) {
      if (step.uses?.startsWith("actions/checkout@")) expect(step.with?.["ref"]).toBeUndefined();
    }
  }
}
