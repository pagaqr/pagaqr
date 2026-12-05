import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import expectedWorkers from "../test/setup/ci-inventory.json" with { type: "json" };
import browserInventory from "../test/setup/ci-browser-inventory.json" with { type: "json" };
import serialBatteries from "../test/setup/ci-serial-batteries.json" with { type: "json" };

import matrix from "./ci-contract-inventory.json" with { type: "json" };

export const REQUIRED_JOBS = [
  "arquitectura",
  "browser",
  "compose-browser",
  "contract",
  "lint",
  "secret-scan",
  "test",
  "typecheck",
];
const NODE = readFileSync(new URL("../.node-version", import.meta.url), "utf8").trim();
export const BROWSER_WORKERS = 2;

// The cases a contract cell must run: every case the shared persistence suite registers, once per
// factory its contract file registers. A skipped, filtered or missing case leaves the cell short.
const SUITE = new URL("../packages/check/src/contracts/persistence/index.ts", import.meta.url);

export function expectedContractCases(file: string): number {
  const shared = readFileSync(SUITE, "utf8").match(/^\s*test\b/gm)?.length ?? 0;
  const source = readFileSync(new URL("../" + file, import.meta.url), "utf8");
  const factories = source.match(/describePersistenceContract\(/g)?.length ?? 0;
  return shared * factories;
}

export function requireContractCases(count: number, file: string): void {
  const expected = expectedContractCases(file);
  if (expected < 1 || count !== expected) {
    throw new Error(
      `The cell ran ${String(count)} cases; the registered persistence contract has ${String(expected)}`,
    );
  }
}

interface BatteryReport {
  name: string;
  count: number;
  workers: number;
}

interface Evidence {
  sha: string;
  job: string;
  status: string;
  profile: string;
  node: string;
  processors: number;
  batteries: BatteryReport[];
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid CI report object");
  return value as Record<string, unknown>;
}

/**
 * The workers a battery really runs on a runner: its profile budget, capped by the cores. A serial battery
 * (`fileParallelism: false`) runs one, whatever its budget says.
 */
export function expectedCiWorkers(name: string, ceiling: number, processors: number): number {
  if ((serialBatteries as readonly string[]).includes(name)) return 1;
  return Math.max(1, Math.min(processors - 1, ceiling));
}

export function verifyEvidence(value: unknown, sha: string): void {
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("Invalid expected commit SHA");
  const data = record(value) as unknown as Evidence;
  if (data.sha !== sha) throw new Error("The tests belong to a different commit");
  if (data.job !== "test" || data.status !== "success") throw new Error("CI test job did not complete");
  if (data.profile !== "eficiente" || data.node !== NODE)
    throw new Error("Unexpected CI test profile or Node version");
  if (!Number.isSafeInteger(data.processors) || data.processors < 1 || !Array.isArray(data.batteries))
    throw new Error("Invalid CI battery data");

  const expected = new Map(Object.entries(expectedWorkers));
  for (const row of data.batteries) {
    const ceiling = expected.get(row.name);
    if (ceiling === undefined) throw new Error("Duplicate or unexpected CI battery");
    expected.delete(row.name);
    if (!Number.isSafeInteger(row.count) || row.count < 1) throw new Error("A CI battery ran no tests");
    if (row.workers !== expectedCiWorkers(row.name, ceiling, data.processors))
      throw new Error("Unexpected effective CI worker count");
  }
  if (expected.size !== 0) throw new Error("Missing CI batteries");
}

export function verifyContractEvidence(value: unknown, sha: string): void {
  const outputs = record(value);
  const cells = Object.entries(matrix.engines).flatMap(([engine, service]) =>
    matrix.nodes.map((node) => ({ key: engine + "_" + node.split(".")[0], engine, service, node })),
  );
  if (Object.keys(outputs).length !== cells.length) throw new Error("Expected eight matrix cell reports");
  for (const { key, engine, service, node } of cells) {
    const item = outputs[key];
    if (typeof item !== "string") throw new Error("Missing matrix cell " + key);
    const data = record(JSON.parse(item));
    if (data["sha"] !== sha) throw new Error("Matrix cell belongs to a different commit: " + key);
    if (
      data["status"] !== "success" ||
      data["profile"] !== "eficiente" ||
      data["engine"] !== engine ||
      data["node"] !== node ||
      data["image"] !== service.image ||
      data["probe"] !== 1
    )
      throw new Error("Unexpected matrix identity, status or probe count: " + key);
    const version = data["serviceVersion"];
    if (
      typeof version !== "string" ||
      (engine === "dynamodb"
        ? version !== "ACTIVE"
        : !version.startsWith(service.image.split(":")[1] ?? "\0"))
    ) {
      throw new Error("Unexpected matrix service version: " + key);
    }
    const processors = data["processors"];
    if (
      typeof processors !== "number" ||
      !Number.isSafeInteger(processors) ||
      processors < 1 ||
      data["workers"] !== Math.max(1, Math.min(processors - 1, service.workers))
    ) {
      throw new Error("Unexpected effective matrix workers: " + key);
    }
    const contract = data["contract"];
    if (
      typeof contract !== "number" ||
      !Number.isSafeInteger(contract) ||
      contract !== (service.contract === null ? 0 : expectedContractCases(service.contract[1] ?? ""))
    ) {
      throw new Error("Unexpected executed matrix contract cases: " + key);
    }
  }
}

export function verifyBrowserRun(value: unknown, requireInventory: boolean): void {
  const report = record(value);
  const count = report["count"];
  const passed = report["passed"];
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 1)
    throw new Error("The browser suite discovered no tests");
  if (report["status"] !== "passed" || passed !== count) {
    const completed = typeof passed === "number" && Number.isSafeInteger(passed) ? passed : 0;
    throw new Error(`The browser suite passed ${completed}/${count} discovered tests`);
  }
  const reportedCases = report["cases"];
  const cases: readonly unknown[] = Array.isArray(reportedCases) ? reportedCases : [];
  if (cases.length !== count || !cases.every((name) => typeof name === "string"))
    throw new Error("Invalid browser case data");
  if (
    requireInventory &&
    (count !== browserInventory.length || [...cases].sort().join("\n") !== browserInventory.join("\n"))
  )
    throw new Error("The browser inventory does not match the required cases");
}

export function assertBuiltHead(sha: string): string {
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("Invalid expected commit SHA");
  const head = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    encoding: "utf8",
  }).trim();
  if (head !== sha) throw new Error("The browser build HEAD differs from GITHUB_SHA");
  return head;
}

export function verifyBrowserEvidence(value: unknown, sha: string): void {
  const report = record(value);
  if (report["sha"] !== sha) throw new Error("The browser tests belong to a different commit");
  if (report["status"] !== "passed" || report["node"] !== NODE || report["profile"] !== "eficiente")
    throw new Error("Unexpected browser status, Node version or profile");
  const projects = report["projects"];
  if (!Array.isArray(projects) || projects.length !== 1 || projects[0] !== "chromium")
    throw new Error("Expected the single Chromium project");
  verifyBrowserRun(report, true);
  const processors = report["processors"];
  if (
    typeof processors !== "number" ||
    !Number.isSafeInteger(processors) ||
    processors < 1 ||
    report["workers"] !== Math.max(1, Math.min(processors - 1, BROWSER_WORKERS))
  )
    throw new Error("Unexpected effective browser workers");
}

export function requireGreenJobs(value: unknown, sha: string): void {
  const needs = record(value);
  if (Object.keys(needs).sort().join(",") !== REQUIRED_JOBS.join(","))
    throw new Error("Unexpected set of required CI jobs");
  for (const job of REQUIRED_JOBS) {
    if (record(needs[job])["result"] !== "success") throw new Error("Required CI job failed: " + job);
  }
  const outputs = record(record(needs["test"])["outputs"]);
  if (typeof outputs["evidence"] !== "string") throw new Error("The test job has no evidence");
  verifyEvidence(JSON.parse(outputs["evidence"]), sha);
  verifyContractEvidence(record(needs["contract"])["outputs"], sha);
  const browserOutputs = record(record(needs["browser"])["outputs"]);
  if (typeof browserOutputs["evidence"] !== "string") throw new Error("The browser job has no evidence");
  verifyBrowserEvidence(JSON.parse(browserOutputs["evidence"]), sha);
}

function main(): void {
  const sha = process.env["GITHUB_SHA"] ?? "";
  if (process.argv[2] === "emit") {
    const raw = readFileSync(process.env["PAGAQR_CI_EVIDENCE_FILE"] ?? "", "utf8");
    const evidence: unknown = JSON.parse(raw);
    verifyEvidence(evidence, sha);
    appendFileSync(process.env["GITHUB_OUTPUT"] ?? "", "evidence=" + JSON.stringify(evidence) + "\n");
    return;
  }
  if (process.argv[2] === "emit-browser") {
    assertBuiltHead(sha);
    const raw = readFileSync(process.env["PAGAQR_CI_E2E_EVIDENCE_FILE"] ?? "", "utf8");
    const evidence: unknown = JSON.parse(raw);
    verifyBrowserEvidence(evidence, sha);
    appendFileSync(process.env["GITHUB_OUTPUT"] ?? "", "evidence=" + JSON.stringify(evidence) + "\n");
    return;
  }
  if (process.argv[2] !== "verify") throw new Error("Expected emit, emit-browser or verify");
  requireGreenJobs(JSON.parse(process.env["PAGAQR_CI_NEEDS"] ?? ""), sha);
  process.stdout.write("Required CI jobs and executed batteries match " + sha + "\n");
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (cause) {
    const message =
      cause instanceof SyntaxError
        ? "Invalid CI JSON"
        : cause instanceof Error
          ? cause.message
          : "Invalid CI evidence";
    process.stderr.write(message + "\n");
    process.exitCode = 1;
  }
}
