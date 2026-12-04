import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BASELINE = "test/setup/branch-coverage-baseline.json";

function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid coverage report");
  return value as Record<string, unknown>;
}

export function coverageFloor(value: unknown): number {
  const floor = object(value)["basisPoints"];
  if (typeof floor !== "number" || !Number.isSafeInteger(floor) || floor < 1 || floor > 10_000) {
    throw new Error("Invalid branch coverage floor");
  }
  return floor;
}

export function checkedBranchCoverage(data: unknown, floor: number, previous?: number) {
  if (previous !== undefined && floor < previous) throw new Error("Branch coverage floor cannot decrease");
  const branches = object(object(object(data)["total"])["branches"]);
  const covered = branches["covered"];
  const total = branches["total"];
  if (
    typeof covered !== "number" ||
    typeof total !== "number" ||
    !Number.isSafeInteger(covered) ||
    !Number.isSafeInteger(total) ||
    total <= 0 ||
    covered < 0 ||
    covered > total
  ) {
    throw new Error("Missing or invalid measured branches");
  }
  const basisPoints = Math.floor((covered * 10_000) / total);
  if (basisPoints < floor) throw new Error("Branch coverage is below the versioned floor");
  return { covered, total, percent: basisPoints / 100 };
}

function previousFloor(base: string | undefined): number | undefined {
  if (base === undefined || base === "") return undefined;
  if (!/^[a-f0-9]{40}$/.test(base)) throw new Error("Invalid coverage base SHA");
  const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", windowsHide: true });
  if (git("ls-tree", "--name-only", base, "--", BASELINE).trim() === "") return undefined;
  return coverageFloor(JSON.parse(git("show", `${base}:${BASELINE}`)));
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const report = process.argv[2];
  if (!report) throw new Error("Missing branch coverage summary");
  const floor = coverageFloor(JSON.parse(readFileSync(BASELINE, "utf8")));
  const result = checkedBranchCoverage(
    JSON.parse(readFileSync(report, "utf8")),
    floor,
    previousFloor(process.env["PAGAQR_COVERAGE_BASE"]),
  );
  const line = `Branch coverage: ${result.covered}/${result.total} (${result.percent}%), floor ${floor / 100}%`;
  console.info(line);
  const summary = process.env["GITHUB_STEP_SUMMARY"];
  if (summary) appendFileSync(summary, line + "\n");
}
