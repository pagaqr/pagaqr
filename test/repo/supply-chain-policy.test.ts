import { execFileSync } from "node:child_process";
import { mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { checkedBranchCoverage, coverageFloor } from "../../tools/branch-coverage.js";
import { commitsWithoutDco } from "../../tools/check-dco.js";
import { highSecurityFindings } from "../../tools/check-sarif.js";

function fixtureGit(cwd: string, ...args: string[]) {
  return execFileSync(
    "git",
    [
      "-c",
      "user.name=Fixture Author",
      "-c",
      "user.email=author@example.invalid",
      "-c",
      "core.hooksPath=.git/hooks",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd, encoding: "utf8", windowsHide: true },
  ).trim();
}

// The fixture creates a repository and reads its commits through real Git processes.
test("requires the author sign-off on every commit in the pull request range", { timeout: 20_000 }, () => {
  using scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-dco-"));
  const git = (...args: string[]) => fixtureGit(scratch.path, ...args);
  git("init", "--quiet");
  git("commit", "--quiet", "--allow-empty", "-m", "Existing history");
  const base = git("rev-parse", "HEAD");
  writeFileSync(join(scratch.path, "fixture.txt"), "Synthetic data");
  git("add", "--", "fixture.txt");
  git("commit", "--quiet", "--signoff", "-m", "Signed contribution");
  expect(commitsWithoutDco(scratch.path, base, git("rev-parse", "HEAD"))).toEqual([]);
  git("commit", "--quiet", "--allow-empty", "-m", "A missing trailer");
  const missing = git("rev-parse", "HEAD");
  git(
    "commit",
    "--quiet",
    "--allow-empty",
    "-m",
    "Somebody else's signing trailer",
    "-m",
    "Signed-off-by: Other Person <other@example.invalid>",
  );
  const wrong = git("rev-parse", "HEAD");
  expect(new Set(commitsWithoutDco(scratch.path, base, wrong))).toEqual(new Set([missing, wrong]));
  expect(() => commitsWithoutDco(scratch.path, "--all", wrong)).toThrow("Invalid DCO range");
});

function report(severity: unknown, id = "js/example") {
  return {
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: { name: "CodeQL" },
          extensions: [
            {
              rules: [
                { id: "js/example", properties: { "security-severity": severity, tags: ["security"] } },
              ],
            },
          ],
        },
        results: [{ ruleId: id }],
      },
    ],
  };
}

test("blocks security findings at the high severity boundary from CodeQL SARIF", () => {
  expect(highSecurityFindings(report("6.9"))).toEqual([]);
  expect(highSecurityFindings(report("7.0"))).toEqual(["js/example"]);
  expect(highSecurityFindings(report(9.9))).toEqual(["js/example"]);
  expect(() => highSecurityFindings(report(7, "unknown"))).toThrow("Undeclared SARIF result");
  expect(() => highSecurityFindings(report("unknown"))).toThrow("Invalid security severity");
  expect(() => highSecurityFindings(report(null))).toThrow("Invalid security severity");
  expect(() => highSecurityFindings({ version: "2.1.0", runs: [] })).toThrow("Missing SARIF analysis");
});

test("keeps the branch coverage floor at least as high as the base revision", () => {
  const report = { total: { branches: { total: 200, covered: 99 } } };
  expect(checkedBranchCoverage(report, 4950, 4500)).toEqual({ total: 200, covered: 99, percent: 49.5 });
  expect(() => checkedBranchCoverage(report, 4950, 5000)).toThrow("floor cannot decrease");
  expect(() => checkedBranchCoverage(report, 5000)).toThrow("below the versioned floor");
  expect(() => checkedBranchCoverage({ total: { branches: { total: 0, covered: 0 } } }, 1000)).toThrow(
    "Missing or invalid measured branches",
  );
  expect(() => coverageFloor({ basisPoints: 0 })).toThrow("Invalid branch coverage floor");
});
