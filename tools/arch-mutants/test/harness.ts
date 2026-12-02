import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ESLint } from "eslint";

export const ROOT = join(import.meta.dirname, "..", "..", "..");

const DEPCRUISE = join(ROOT, "node_modules", "dependency-cruiser", "bin", "dependency-cruiser.mjs");
const TSC = join(ROOT, "node_modules", "typescript", "bin", "tsc");

/** Writes temporary mutant files, runs the check and always removes them. */
export async function withMutants<T>(files: Record<string, string>, check: () => Promise<T> | T): Promise<T> {
  const written: string[] = [];
  let result: T;
  try {
    for (const [relative, content] of Object.entries(files)) {
      const absolute = join(ROOT, relative);
      mkdirSync(dirname(absolute), { recursive: true });
      writeFileSync(absolute, content);
      written.push(absolute);
    }
    result = await check();
  } finally {
    for (const absolute of written) rmSync(absolute, { force: true });
  }
  const leftovers = written.filter((absolute) => existsSync(absolute));
  if (leftovers.length > 0) throw new Error(`mutants left behind: ${leftovers.join(", ")}`);
  return result;
}

export interface Violation {
  readonly rule: string;
  readonly from: string;
  readonly to: string;
}

/** Runs dependency-cruiser over the packages and returns the violations of our rules. */
export function depcruiseViolations(): Violation[] {
  const result = spawnSync(
    process.execPath,
    [DEPCRUISE, "packages", "--config", ".dependency-cruiser.cjs", "--output-type", "json"],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  if (!result.stdout) throw new Error(`dependency-cruiser produced no output: ${result.stderr}`);
  const report = JSON.parse(result.stdout) as {
    summary: { violations: Array<{ rule: { name: string }; from: string; to: string }> };
  };
  return report.summary.violations.map((v) => ({ rule: v.rule.name, from: v.from, to: v.to }));
}

/** Lints one file with the repository's ESLint config and returns the rule ids it reports. */
export async function eslintRules(relativeFile: string): Promise<string[]> {
  const eslint = new ESLint({ cwd: ROOT });
  const [result] = await eslint.lintFiles([join(ROOT, relativeFile)]);
  return (result?.messages ?? []).map((m) => m.ruleId ?? `fatal: ${m.message}`);
}

/** Type-checks the core project in isolation and returns the TypeScript error codes. */
export function tscCoreErrors(): string[] {
  const result = spawnSync(
    process.execPath,
    [TSC, "--noEmit", "-p", join("packages", "pagaqr", "tsconfig.core.json")],
    { cwd: ROOT, encoding: "utf8" },
  );
  return [...(result.stdout + result.stderr).matchAll(/error (TS\d+)/g)].map((m) => m[1] ?? "");
}
