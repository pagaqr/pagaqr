import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdtempDisposableSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { REQUIRED_JOBS } from "../../tools/ci-required.js";

const ROOT = join(import.meta.dirname, "..", "..");
const WORKFLOWS = join(ROOT, ".github", "workflows");
const IMAGE =
  "ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f";
const INSTALL_ACTION = "gacts/gitleaks@cefb14c48dd747562cb3de7727c1fdb4001839ec";

type Trigger = string | string[] | Record<string, unknown>;

interface Step {
  id?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
  "continue-on-error"?: unknown;
}

interface Job {
  permissions?: unknown;
  needs?: string[];
  steps?: Step[];
  "continue-on-error"?: unknown;
}

function workflows() {
  return readdirSync(WORKFLOWS)
    .filter((name) => /\.ya?ml$/.test(name))
    .map((name) => ({
      file: name,
      ...(parse(readFileSync(join(WORKFLOWS, name), "utf8")) as {
        permissions?: unknown;
        on: Trigger;
        jobs: Record<string, Job>;
      }),
    }));
}

function triggerNames(trigger: Trigger): string[] {
  return typeof trigger === "string" ? [trigger] : Array.isArray(trigger) ? trigger : Object.keys(trigger);
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true }).trim();
}

function fixtureCommit(cwd: string): void {
  git(
    cwd,
    "-c",
    "user.name=Scanner Fixture",
    "-c",
    "user.email=scanner@example.invalid",
    "-c",
    "commit.gpgsign=false",
    "-c",
    "core.hooksPath=.git/hooks",
    "commit",
    "--quiet",
    "-m",
    "Add a scanner fixture",
  );
}

function scan(cwd: string, args: string[]) {
  const binary = process.env["PAGAQR_TEST_GITLEAKS"];
  const common = { cwd, encoding: "utf8" as const, windowsHide: true, timeout: 90_000 };
  if (binary) {
    expect(spawnSync(binary, ["version"], common).stdout.trim()).toBe("8.30.1");
    return spawnSync(binary, args, common);
  }
  return spawnSync(
    "docker",
    [
      "run",
      "--rm",
      "--network",
      "none",
      "--env",
      "GIT_CONFIG_COUNT=1",
      "--env",
      "GIT_CONFIG_KEY_0=safe.directory",
      "--env",
      "GIT_CONFIG_VALUE_0=/repository",
      "--mount",
      "type=bind,source=" + cwd + ",target=/repository",
      "--workdir",
      "/repository",
      IMAGE,
      ...args,
    ],
    common,
  );
}

test("runs a commit-pinned scanner over the full history as a required job", () => {
  const ci = workflows().find(({ file }) => file === "ci.yml");
  const job = ci?.jobs["secret-scan"];
  expect(job).toBeDefined();
  expect(job?.steps?.find((step) => step.uses?.startsWith("actions/checkout@"))?.with).toMatchObject({
    "fetch-depth": 0,
    "persist-credentials": false,
  });
  expect(job?.steps?.find((step) => step.uses === INSTALL_ACTION)).toMatchObject({
    id: "gitleaks",
    with: { version: "8.30.1", run: "false" },
  });
  const scanner = job?.steps?.find((step) => step.run?.includes("GITLEAKS_BIN"));
  expect(scanner?.run?.trim()).toBe(
    '"$GITLEAKS_BIN" git --config=.gitleaks.toml --redact=100 --no-banner ' +
      "--ignore-gitleaks-allow --log-opts='--all --full-history -m' .",
  );
  expect(scanner?.env?.["GITLEAKS_BIN"]).toBe("${{ steps.gitleaks.outputs.gitleaks-bin }}");
  for (const scope of [job, ...(job?.steps ?? [])]) {
    expect([undefined, false]).toContain(scope?.["continue-on-error"]);
  }
  expect(ci?.jobs["required"]?.needs).toContain("secret-scan");
  expect(REQUIRED_JOBS).toContain("secret-scan");
});

test("finds a synthetic pey signing secret in earlier branch history", () => {
  const scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-leak-probe-"));
  try {
    const cwd = scratch.path;
    git(cwd, "init", "--quiet", "--initial-branch=main");
    const scannerConfig = join(ROOT, ".gitleaks.toml");
    const directives = readFileSync(scannerConfig, "utf8")
      .split(/\r?\n/)
      .filter((line) => !line.trimStart().startsWith("#"))
      .join("\n");
    expect(directives).not.toMatch(/\ballowlists?\b/i);
    copyFileSync(scannerConfig, join(cwd, ".gitleaks.toml"));
    writeFileSync(join(cwd, "marker.txt"), "ordinary fixture marker\n");
    git(cwd, "add", "--", "marker.txt");
    fixtureCommit(cwd);
    const common = [
      "git",
      "--config=.gitleaks.toml",
      "--redact=100",
      "--no-banner",
      "--ignore-gitleaks-allow",
    ];
    const all = [
      ...common,
      "--log-opts=--all --full-history -m",
      "--report-format=json",
      "--report-path=report.json",
      ".",
    ];
    const clean = scan(cwd, all);
    expect(clean.status, clean.error?.message ?? clean.stderr).toBe(0);
    const secret = [
      "whsec",
      createHash("sha256").update("deterministic scanner fixture").digest("base64"),
    ].join("_");
    const defaultProbe = [
      "ghp",
      createHash("sha256").update("default rule fixture").digest("hex").slice(0, 36),
    ].join("_");
    git(cwd, "switch", "--quiet", "-c", "history-fixture");
    writeFileSync(join(cwd, "marker.txt"), "material " + secret + "\n");
    writeFileSync(join(cwd, "default-marker.txt"), "material " + defaultProbe + "\n");
    git(cwd, "add", "--", "marker.txt", "default-marker.txt");
    fixtureCommit(cwd);
    git(cwd, "switch", "--quiet", "main");
    expect(readFileSync(join(cwd, "marker.txt"), "utf8")).not.toContain(secret);
    const leaked = scan(cwd, all);
    expect(leaked.status, leaked.error?.message ?? leaked.stderr).toBe(1);
    const report = readFileSync(join(cwd, "report.json"), "utf8");
    const entries = JSON.parse(report) as { RuleID: string; File: string }[];
    expect(entries.some((item) => item.RuleID === "pey-webhook-secret" && item.File === "marker.txt")).toBe(
      true,
    );
    expect(entries.some((item) => item.RuleID === "github-pat" && item.File === "default-marker.txt")).toBe(
      true,
    );
    expect(report + leaked.stdout + leaked.stderr).not.toContain(secret);
    expect(report + leaked.stdout + leaked.stderr).not.toContain(defaultProbe);

    writeFileSync(join(cwd, "prepared.txt"), "material " + secret + "\n");
    const staged = [...common, "--pre-commit", "--staged", "."];
    expect(scan(cwd, staged).status).toBe(0);
    git(cwd, "add", "--", "prepared.txt");
    const prepared = scan(cwd, staged);
    expect(prepared.status).toBe(1);
    expect(prepared.stdout + prepared.stderr).not.toContain(secret);
  } finally {
    scratch.remove();
  }
}, 160_000);

test("activates the repository hooks on install, and skips outside a checkout", () => {
  using scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-hooks-"));
  const installer = join(ROOT, "tools", "install-git-hooks.mjs");
  // Outside a git checkout there is nothing to configure and the install goes on.
  expect(spawnSync(process.execPath, [installer, scratch.path]).status).toBe(0);
  git(scratch.path, "init", "--quiet");
  writeFileSync(join(scratch.path, ".githooks"), "");
  expect(spawnSync(process.execPath, [installer, scratch.path]).status).toBe(0);
  const configured = spawnSync("git", ["config", "--local", "--get", "core.hooksPath"], {
    cwd: scratch.path,
    encoding: "utf8",
  });
  expect(configured.stdout.trim()).toBe(".githooks");
  const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
    scripts: Record<string, string>;
  };
  expect(manifest.scripts["prepare"]).toBe("node tools/install-git-hooks.mjs");
});

test("keeps the pre-commit hook executable in the Git index", () => {
  expect(git(ROOT, "ls-files", "--stage", "--", ".githooks/pre-commit")).toMatch(
    /^100755 [a-f0-9]+ 0\t\.githooks\/pre-commit$/,
  );
});

function shell(): string {
  if (process.platform !== "win32") return "/bin/sh";
  const gitCore = git(ROOT, "--exec-path");
  return join(gitCore, "..", "..", "..", "usr", "bin", "sh.exe");
}

function hook(cwd: string) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.toLowerCase() === "path") delete env[key];
  env["PATH"] = cwd;
  return spawnSync(shell(), [join(ROOT, ".githooks", "pre-commit")], {
    cwd,
    env,
    encoding: "utf8",
    windowsHide: true,
  });
}

test("blocks preparing a commit when gitleaks is missing", () => {
  const scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-hook-missing-"));
  try {
    const result = hook(scratch.path);
    expect(result.status, result.stderr).toBe(1);
    expect(result.stderr).toContain("Gitleaks no está instalado");
  } finally {
    scratch.remove();
  }
});

test("passes only staged Git content to the hook scanner and propagates its result", () => {
  const scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-hook-present-"));
  try {
    writeFileSync(join(scratch.path, "gitleaks"), '#!/bin/sh\nprintf "%s\\n" "$@"\nexit 7\n', {
      mode: 0o755,
    });
    const result = hook(scratch.path);
    expect(result.status, result.stderr).toBe(7);
    expect(result.stdout.trim().split(/\r?\n/)).toEqual([
      "git",
      "--config=.gitleaks.toml",
      "--pre-commit",
      "--staged",
      "--redact=100",
      "--ignore-gitleaks-allow",
      "--no-banner",
      ".",
    ]);
  } finally {
    scratch.remove();
  }
});

test("uses least privileges at workflow and job level", () => {
  const definitions = workflows();
  expect(definitions.length).toBeGreaterThan(0);
  for (const workflow of definitions) {
    expect(workflow.permissions, workflow.file).toEqual({});
    for (const [id, job] of Object.entries(workflow.jobs)) {
      const needsCheckout = job.steps?.some((step) => step.uses?.startsWith("actions/checkout@"));
      const staging = workflow.file === "release.yml" && id === "stage";
      const preparesRelease = workflow.file === "release.yml" && id === "prepare";
      // Reads the CI runs of the deployed SHA and writes the commit status Vercel waits for.
      const verifiesDeployment = workflow.file === "deploy-verify.yml" && id === "verify";
      const finalizesRelease = workflow.file === "release.yml" && id === "finalize";
      const scansCode = workflow.file === "codeql.yml" && id === "analyze";
      const reportsProduction = reportsMonitorFailure(workflow.file, id);
      const permissions = reportsProduction
        ? { issues: "write" }
        : finalizesRelease
          ? { actions: "read", contents: "write" }
          : scansCode
            ? { actions: "read", contents: "read", "security-events": "write" }
            : staging
              ? { "id-token": "write" }
              : preparesRelease
                ? { contents: "read", actions: "read" }
                : verifiesDeployment
                  ? { actions: "read", contents: "read", statuses: "write" }
                  : needsCheckout
                    ? { contents: "read" }
                    : {};
      expect(job.permissions, workflow.file + "/" + id).toEqual(permissions);
    }
  }
});

test("forbids pull_request_target in every workflow", () => {
  expect(triggerNames("pull_request_target")).toContain("pull_request_target");
  expect(triggerNames(["push", "pull_request_target"])).toContain("pull_request_target");
  expect(triggerNames({ pull_request_target: { types: ["opened"] } })).toContain("pull_request_target");
  const definitions = workflows();
  expect(definitions.length).toBeGreaterThan(0);
  for (const workflow of definitions) {
    expect(triggerNames(workflow.on), workflow.file).not.toContain("pull_request_target");
  }
});

test("directs vulnerability reports to the private repository advisory", () => {
  const security = readFileSync(join(ROOT, "SECURITY.md"), "utf8");
  expect(security).toMatch(/\]\(https:\/\/github\.com\/pagaqr\/pagaqr\/security\/advisories\/new\)/);
});

function reportsMonitorFailure(workflow: string, job: string): boolean {
  return (
    (workflow === "production-monitor.yml" && job === "report") ||
    (workflow === "production-monitor-exercise.yml" && job === "report-exercise") ||
    (workflow === "monitor-notify.yml" && job === "publish-monitor-issue")
  );
}
