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
    if (files[index] !== "pey-contract.yml") expect(providesSecrets(workflow), workflow.name).toBe(false);
  }
});
