import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import {
  requireGreenJobs,
  BROWSER_WORKERS,
  expectedContractCases,
  expectedCiWorkers,
  REQUIRED_JOBS,
  verifyContractEvidence,
  verifyEvidence,
} from "../../tools/ci-required.js";
import inventory from "../setup/ci-inventory.json" with { type: "json" };
import serialBatteries from "../setup/ci-serial-batteries.json" with { type: "json" };
import browserInventory from "../setup/ci-browser-inventory.json" with { type: "json" };
import { workersFor } from "../setup/execution-profiles.js";
import { PROJECT_BATTERIES, vitestProjects } from "../setup/vitest-projects.js";

import matrix from "../../tools/ci-contract-inventory.json" with { type: "json" };

const ROOT = join(import.meta.dirname, "..", "..");
const WORKFLOWS = join(ROOT, ".github", "workflows");
const SHA = "a".repeat(40);

interface Job {
  name?: string;
  env?: Record<string, unknown>;
  steps?: { run?: string; env?: Record<string, unknown> }[];
  if?: string;
  needs?: string[];
  outputs?: Record<string, string>;
}

function load(file: string) {
  return parse(readFileSync(join(WORKFLOWS, file), "utf8")) as {
    on: Record<string, unknown>;
    jobs: Record<string, Job>;
  };
}

function evidence() {
  return {
    sha: SHA,
    job: "test",
    profile: "eficiente",
    node: readFileSync(join(ROOT, ".node-version"), "utf8").trim(),
    processors: 4,
    status: "success",
    batteries: Object.entries(inventory).map(([name, limit]) => ({
      name,
      workers: expectedCiWorkers(name, limit, 4),
      count: 1,
    })),
  };
}

function matrixEvidence() {
  return Object.fromEntries(
    Object.entries(matrix.engines).flatMap(([engine, service]) =>
      matrix.nodes.map((node) => [
        engine + "_" + node.split(".")[0],
        JSON.stringify({
          sha: SHA,
          engine,
          node,
          image: service.image,
          serviceVersion: engine === "dynamodb" ? "ACTIVE" : service.image.split(":")[1],
          status: "success",
          profile: "eficiente",
          probe: 1,
          workers: service.workers,
          processors: 4,
          contract: service.contract ? expectedContractCases(service.contract[1] ?? "") : 0,
        }),
      ]),
    ),
  );
}

function browserEvidence() {
  const node = readFileSync(join(ROOT, ".node-version"), "utf8").trim();
  return {
    sha: SHA,
    status: "passed",
    profile: "eficiente",
    node,
    processors: 4,
    workers: 2,
    projects: ["chromium"],
    cases: browserInventory,
    count: browserInventory.length,
    passed: browserInventory.length,
  };
}

function needs(report: unknown = evidence(), browser: unknown = browserEvidence()) {
  return {
    arquitectura: { result: "success" },
    browser: { result: "success", outputs: { evidence: JSON.stringify(browser) } },
    "compose-browser": { result: "success" },
    contract: { result: "success", outputs: matrixEvidence() },
    lint: { result: "success" },
    "secret-scan": { result: "success" },
    test: { result: "success", outputs: { evidence: JSON.stringify(report) } },
    typecheck: { result: "success" },
  };
}

test("rejects results from a different commit", () => {
  expect(() => requireGreenJobs(needs(), SHA)).not.toThrow();
  expect(() => requireGreenJobs(needs({ ...evidence(), sha: "b".repeat(40) }), SHA)).toThrow(
    "different commit",
  );
});

test("rejects browser evidence from another commit or an empty Chromium run", () => {
  expect(() =>
    requireGreenJobs(needs(evidence(), { ...browserEvidence(), sha: "b".repeat(40) }), SHA),
  ).toThrow("browser tests belong to a different commit");
  expect(() => requireGreenJobs({ ...needs(), browser: { result: "success", outputs: {} } }, SHA)).toThrow(
    "browser job has no evidence",
  );
  for (const invalid of [
    { count: 0, passed: 0 },
    { passed: 0 },
    { projects: ["webkit"] },
    { projects: ["chromium", "firefox"] },
    { workers: 1 },
    { node: "24.18.0" },
    { profile: "ligero" },
    { status: "failed" },
  ]) {
    expect(() => requireGreenJobs(needs(evidence(), { ...browserEvidence(), ...invalid }), SHA)).toThrow();
  }
  expect(BROWSER_WORKERS).toBe(workersFor("e2e", { TEST_PROFILE: "eficiente" }, 64));
});

test("rejects an incomplete or substituted browser inventory", () => {
  const report = browserEvidence();
  const [smoke, ...remaining] = browserInventory;
  for (const invalid of [
    { count: 1, passed: 1, cases: [smoke] },
    { cases: ["different file > replacement case", ...remaining] },
    { cases: [...remaining, remaining[0]] },
  ]) {
    expect(() => requireGreenJobs(needs(evidence(), { ...report, ...invalid }), SHA)).toThrow(
      "browser inventory",
    );
  }
});

function exerciseBrowserEmitter(expectedSha: string, report: object) {
  const scratch = mkdtempSync(join(tmpdir(), "pagaqr-browser-emitter-"));
  const evidenceFile = join(scratch, "evidence.json");
  const output = join(scratch, "output");
  try {
    writeFileSync(evidenceFile, JSON.stringify(report));
    writeFileSync(output, "");
    const run = spawnSync(process.execPath, ["tools/ci-required.ts", "emit-browser"], {
      cwd: ROOT,
      env: {
        ...process.env,
        GITHUB_SHA: expectedSha,
        GITHUB_OUTPUT: output,
        PAGAQR_CI_E2E_EVIDENCE_FILE: evidenceFile,
      },
      encoding: "utf8",
    });
    if (run.error) throw run.error;
    return { code: run.status, diagnostic: run.stderr.trim(), output: readFileSync(output, "utf8") };
  } finally {
    rmSync(scratch, { recursive: true });
  }
}

const gitHead = () => execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();

test("the browser emitter rejects invalid evidence before writing an output", () => {
  const head = gitHead();
  const valid = { ...browserEvidence(), sha: head };
  const accepted = exerciseBrowserEmitter(head, valid);
  expect(accepted.code).toBe(0);
  expect(accepted.output).toContain("evidence=");
  for (const invalid of [
    { count: 0, passed: 0, cases: [] },
    { sha: "b".repeat(40) },
    { count: 1, passed: 1, cases: browserInventory.slice(0, 1) },
  ]) {
    expect(exerciseBrowserEmitter(head, { ...valid, ...invalid })).toMatchObject({ code: 1, output: "" });
  }
});

test("the browser emitter rejects a claimed SHA that differs from HEAD", () => {
  const claimed = (gitHead().startsWith("a") ? "b" : "a").repeat(40);
  expect(exerciseBrowserEmitter(claimed, { ...browserEvidence(), sha: claimed })).toEqual({
    code: 1,
    diagnostic: "The browser build HEAD differs from GITHUB_SHA",
    output: "",
  });
});

test("rejects missing, failed, cancelled or skipped jobs before any green result", () => {
  for (const result of ["failure", "cancelled", "skipped"]) {
    for (const job of REQUIRED_JOBS) {
      expect(() => requireGreenJobs({ ...needs(), [job]: { result } }, SHA)).toThrow(job);
    }
  }
  const { lint, ...missing } = needs();
  expect(lint.result).toBe("success");
  expect(() => requireGreenJobs(missing, SHA)).toThrow("required CI jobs");
  expect(() => requireGreenJobs({ ...needs(), test: { result: "success", outputs: {} } }, SHA)).toThrow(
    "no evidence",
  );
});

test("rejects a missing or repeated battery, no executed case and a displaced worker budget", () => {
  const report = evidence();
  const [first, ...rest] = report.batteries;
  if (!first) throw new Error("The CI inventory is empty");
  for (const batteries of [
    rest,
    [...rest, first, first],
    [...rest, { ...first, count: 0 }],
    [...rest, { ...first, workers: 8 }],
  ]) {
    expect(() => verifyEvidence({ ...report, batteries }, SHA)).toThrow();
  }
  expect(() => verifyEvidence({ ...report, profile: "ligero" }, SHA)).toThrow("profile");
});

// A serial project (`fileParallelism: false`) runs one worker whatever its budget says, and Vitest reports it so.
// On a two-core runner every budget collapses to one, which hid the difference until a larger runner exposed it.
test("expects the workers each project really runs, on any runner size", () => {
  for (const cpus of [2, 4, 8, 16]) {
    for (const project of vitestProjects({ TEST_PROFILE: "eficiente" }, cpus)) {
      const name = typeof project.test?.name === "string" ? project.test.name : "";
      const ceiling = (inventory as Record<string, number>)[name];
      if (ceiling === undefined) continue;
      const effective = project.test?.fileParallelism === false ? 1 : project.test?.maxWorkers;
      expect(expectedCiWorkers(name, ceiling, cpus), `${name} con ${String(cpus)} CPU`).toBe(effective);
    }
  }
});

test("lists as serial exactly the projects that run their files one at a time", () => {
  const serial = vitestProjects({ TEST_PROFILE: "eficiente" }, 4)
    .filter((project) => project.test?.fileParallelism === false)
    .map((project) => (typeof project.test?.name === "string" ? project.test.name : ""))
    .sort();
  expect([...serialBatteries].sort()).toEqual(serial);
});

test("requires the explicit CI execution profile", () => {
  const { jobs } = load("ci.yml");
  const job = jobs["test"];
  expect(job?.env?.["TEST_PROFILE"]).toBe("eficiente");
  expect(job?.env?.["VITEST_MAX_WORKERS"]).toBeUndefined();
  expect(job?.steps?.some((step) => step.run?.includes("ci-evidence.ts"))).toBe(true);
  for (const step of job?.steps ?? []) {
    if (step.run?.includes("pnpm test")) {
      expect(step.run).not.toMatch(/--maxWorkers|VITEST_MAX_WORKERS|TEST_PROFILE=/);
      expect(step.env?.["TEST_PROFILE"] ?? job?.env?.["TEST_PROFILE"]).toBe("eficiente");
      expect(step.env?.["VITEST_MAX_WORKERS"]).toBeUndefined();
    }
  }
  expect(Object.keys(inventory).sort()).toEqual(Object.keys(PROJECT_BATTERIES).sort());
  for (const [name, battery] of Object.entries(PROJECT_BATTERIES)) {
    expect(inventory[name as keyof typeof inventory], name).toBe(
      workersFor(battery, { TEST_PROFILE: "eficiente" }, 64),
    );
  }
});

test("rejects matrix evidence from a different commit", () => {
  const outputs = matrixEvidence();
  expect(() => verifyContractEvidence(outputs, SHA)).not.toThrow();
  const cell = JSON.parse(outputs["postgres_24"] ?? "{}") as Record<string, unknown>;
  expect(() =>
    verifyContractEvidence(
      { ...outputs, postgres_24: JSON.stringify({ ...cell, sha: "b".repeat(40) }) },
      SHA,
    ),
  ).toThrow("different commit");
});

test("rejects missing cells, empty probes, missing contracts and invalid workers", () => {
  const outputs = matrixEvidence();
  const { postgres_24: first, ...missing } = outputs;
  expect(() => verifyContractEvidence(missing, SHA)).toThrow("eight matrix cell");
  expect(() => verifyContractEvidence({ ...missing, unexpected: first }, SHA)).toThrow(
    "Missing matrix cell postgres_24",
  );
  const dynamo = JSON.parse(outputs["dynamodb_26"] ?? "{}") as Record<string, unknown>;
  expect(() =>
    verifyContractEvidence(
      { ...outputs, dynamodb_26: JSON.stringify({ ...dynamo, serviceVersion: "CREATING" }) },
      SHA,
    ),
  ).toThrow("Unexpected matrix service version");
  const report = JSON.parse(first ?? "{}") as Record<string, unknown>;
  for (const bad of [
    { probe: 0 },
    { serviceVersion: "18.9" },
    { contract: 0 },
    { contract: Number(report["contract"]) - 1 },
    { workers: 3 },
    { profile: "ligero" },
    { status: "failure" },
  ]) {
    expect(() =>
      verifyContractEvidence({ ...outputs, postgres_24: JSON.stringify({ ...report, ...bad }) }, SHA),
    ).toThrow("postgres_24");
  }
});
