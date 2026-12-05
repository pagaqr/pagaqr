import { spawn } from "node:child_process";
import { existsSync, mkdtempDisposableSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { RiskControl } from "./index.js";
import { jsonObject } from "./files.js";

export type CaseStatus = "passed" | "assertion" | "unrelated" | "missing" | "timeout" | "setup";
export interface CaseResult {
  code: number | null;
  status: CaseStatus;
  assertion: string;
  executedTests: number;
  command?: readonly string[];
}
export type CaseRunner = (root: string, test: RiskControl["test"]) => Promise<CaseResult>;

const require = createRequire(import.meta.url);

type CaseOutcome = Omit<CaseResult, "executedTests">;

function empty(status: CaseStatus, code: number | null = null): CaseOutcome {
  return { code, status, assertion: "" };
}

function samePath(a: string, b: string): boolean {
  const normalize = (value: string) => {
    const absolute = resolve(value);
    return process.platform === "win32" ? absolute.toLowerCase() : absolute;
  };
  return normalize(a) === normalize(b);
}

function assertionLine(message: unknown): string | undefined {
  if (typeof message !== "string") return undefined;
  const lines = message.split(/\r?\n/);
  const assertion = lines.find((line) => /^AssertionError:/.test(line));
  if (assertion !== undefined) return assertion;
  // Vitest's promise matchers preserve a captured Error stack instead of the AssertionError stack.
  const first = lines[0];
  if (
    first?.startsWith("Error: expected ") &&
    lines.some((line) =>
      /^\s+at Assertion\.__VITEST_(?:RESOLVES|REJECTS)__ \([^)]*[/\\]vitest[/\\]dist[/\\]/.test(line),
    )
  ) {
    return first;
  }
  return undefined;
}

function classifyOutcome(
  data: unknown,
  testFile: string,
  testName: string,
  code: number | null,
): CaseOutcome {
  const report = jsonObject(data, "test report");
  if (!Array.isArray(report["testResults"])) return empty("setup", code);
  const named: Record<string, unknown>[] = [];
  let otherFailed = false;
  for (const entry of report["testResults"]) {
    const group = jsonObject(entry, "file result");
    const selectedFile = typeof group["name"] === "string" && samePath(group["name"], testFile);
    if (!Array.isArray(group["assertionResults"])) return empty("setup", code);
    if (group["status"] === "failed" && group["assertionResults"].length === 0) return empty("setup", code);
    for (const row of group["assertionResults"]) {
      const item = jsonObject(row, "assertion result");
      const titles = item["ancestorTitles"];
      const qualified =
        Array.isArray(titles) &&
        titles.every((title) => typeof title === "string") &&
        typeof item["title"] === "string"
          ? [...titles, item["title"]].join(" > ")
          : undefined;
      if (selectedFile && (item["fullName"] === testName || qualified === testName)) named.push(item);
      else if (item["status"] === "failed") otherFailed = true;
    }
  }
  if (otherFailed) return empty("unrelated", code);
  const current = named.length === 1 ? named[0] : undefined;
  if (!current) return empty("missing", code);
  if (current["status"] === "passed" && code === 0) return empty("passed", code);
  if (current["status"] !== "failed" || code === 0 || code === null) return empty("missing", code);
  const messages: unknown[] = Array.isArray(current["failureMessages"]) ? current["failureMessages"] : [];
  const assertion = messages.map(assertionLine).find((line) => line !== undefined);
  return assertion ? { code, status: "assertion", assertion } : empty("unrelated", code);
}

export function classifyReport(
  data: unknown,
  testFile: string,
  testName: string,
  code: number | null,
): CaseResult {
  const outcome = classifyOutcome(data, testFile, testName, code);
  const { testResults } = jsonObject(data, "test report");
  let executedTests = 0;
  if (Array.isArray(testResults)) {
    for (const file of testResults) {
      const { assertionResults } = jsonObject(file, "file result");
      if (!Array.isArray(assertionResults)) continue;
      for (const assertion of assertionResults) {
        const { status } = jsonObject(assertion, "assertion result");
        if (status === "passed" || status === "failed") executedTests++;
      }
    }
  }
  return { ...outcome, executedTests };
}

export function createVitestRunner(env: NodeJS.ProcessEnv = process.env): CaseRunner {
  return async (root, test) => {
    const runner = join(dirname(require.resolve("vitest/package.json")), "vitest.mjs");
    using report = mkdtempDisposableSync(join(tmpdir(), "pagaqr-report-"));
    const output = join(realpathSync(report.path), "report.json");
    const testFile = join(root, test.path);
    const pattern = `^${test.name.replace(/[.*+?^$\u007B\u007D()|[\]\\]/g, "\\$&")}$`;
    const args = [
      runner,
      "run",
      "--root",
      root,
      "--reporter",
      "json",
      "--outputFile",
      output,
      ...(test.project === undefined ? [] : ["--project", test.project]),
      testFile,
      "-t",
      pattern,
    ];
    const command = [process.execPath, ...args];
    const child = spawn(process.execPath, args, { cwd: root, env, stdio: "ignore", windowsHide: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, 20_000);
    const code = await new Promise<number | null>((done) => {
      child.once("error", () => done(null));
      child.once("close", done);
    }).finally(() => clearTimeout(timer));
    if (timedOut) return { ...empty("timeout", code), command, executedTests: 0 };
    if (code === null || !existsSync(output)) return { ...empty("setup", code), command, executedTests: 0 };
    try {
      return {
        ...classifyReport(JSON.parse(readFileSync(output, "utf8")), testFile, test.name, code),
        command,
      };
    } catch {
      return { ...empty("setup", code), command, executedTests: 0 };
    }
  };
}
