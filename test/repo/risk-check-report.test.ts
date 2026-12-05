import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { parse } from "yaml";
import {
  renderRiskReport,
  requireCheckoutRevision,
  summarizeRiskReport,
} from "../../tools/risk-check/report.js";

test("runs the repository risk checks before the required test evidence and archives both formats", () => {
  const workflow = readFileSync(join(import.meta.dirname, "../../.github/workflows/ci.yml"), "utf8");
  const ci = parse(workflow) as {
    jobs: { test: { steps: { id?: string; run?: string; with?: { name?: string; path?: string } }[] } };
  };
  const steps = ci.jobs.test.steps;
  const check = steps.findIndex(({ id }) => id === "risk-check");
  const upload = steps.findIndex((step) => step.with?.name === "pagaqr-risk-check-${{ github.sha }}");
  expect(check).toBeGreaterThanOrEqual(0);
  expect(steps[check]?.run).toContain("tools/risk-check/ci.ts");
  expect(upload).toBeGreaterThan(check);
  expect(upload).toBeLessThan(steps.findIndex(({ id }) => id === "evidence"));
  expect(steps[upload]?.with?.path?.trim().split("\n")).toEqual([
    "${{ runner.temp }}/pagaqr-risk-check.json",
    "${{ runner.temp }}/pagaqr-risk-check.txt",
  ]);
});

test("rejects reporting a checkout under a different SHA", () => {
  const revision = "a".repeat(40);
  expect(requireCheckoutRevision(revision, revision)).toBe(revision);
  expect(() => requireCheckoutRevision("b".repeat(40), revision)).toThrow(/does not match GITHUB_SHA/);
});

test("refuses to label a modified checkout with its committed SHA", () => {
  const revision = "a".repeat(40);
  expect(() =>
    requireCheckoutRevision(revision, revision, " M packages/check/src/manifest/index.ts"),
  ).toThrow(/Risk check checkout is not clean/);
});

test("keeps the external part of a tested risk in the report", () => {
  const revision = "a".repeat(40);
  const control = {
    id: "canonical-url",
    status: "detected",
    baseline: "passed",
    executedTests: 1,
    restored: true,
    test: { path: "installer.test.ts", name: "checks the installed endpoint" },
    externalReason: "The merchant registers the endpoint on the provider portal.",
  };
  const report = {
    ok: true,
    controls: [control],
    notCovered: [{ id: "external", reason: "Merchant operation" }],
  };
  expect(summarizeRiskReport(report)).toMatchObject({
    coveredRisks: 1,
    partiallyCoveredRisks: 1,
    uncoveredRisks: 1,
  });
  expect(renderRiskReport(report, revision)).toContain(control.externalReason);
});

test("documents selecting a CI run separately from the revision named by its report", () => {
  const guide = readFileSync(join(import.meta.dirname, "../../docs/compliance/como-auditar.md"), "utf8");
  const section = guide.split("## Reporte de CI por SHA")[1] ?? "";
  expect(section).toContain('--commit "$head_sha"');
  expect(section).toContain("runs/$run_id/artifacts");
  expect(section).toContain("set -euo pipefail");
  expect(section).toContain("tools/risk-check/artifact-name.mjs");
  expect(section).toContain('--arg sha "$artifact_sha"');
});

test("selects the risk report artifact by the inspected commit even when the PR head differs", () => {
  const script = fileURLToPath(new URL("../../tools/risk-check/artifact-name.mjs", import.meta.url));
  const head = "a".repeat(40);
  const merge = "b".repeat(40);
  const select = (names: string[], flag?: string) =>
    spawnSync(process.execPath, flag === undefined ? [script] : [script, flag], {
      input: names.join("\n"),
      encoding: "utf8",
      windowsHide: true,
    });
  const legacy = "pagaqr-check-" + merge;
  for (const inspected of [head, merge]) {
    const artifact = "pagaqr-risk-check-" + inspected;
    const run = select([legacy, artifact]);
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout.trim()).toBe(artifact);
  }
  expect(select([legacy]).status).toBe(1);
  expect(select([legacy], "--fixture").stdout.trim()).toBe(legacy);
  expect(select(["pagaqr-risk-check-" + head, "pagaqr-risk-check-" + merge]).status).toBe(1);
});

test("opens the text report with all four counts and links to the audit guide at that revision", () => {
  const revision = "a".repeat(40);
  const control = {
    id: "notice-control",
    status: "detected",
    baseline: "passed",
    executedTests: 1,
    restored: true,
    test: { path: "notice.test.ts", name: "checks the notice" },
  };
  const text = renderRiskReport(
    {
      ok: false,
      controls: [control, { ...control, id: "missing-control", status: "survived" }],
      notCovered: [{ id: "external", reason: "Merchant operation" }],
    },
    revision,
  );
  expect(text.split("\n")[0]).toBe(
    "2 riesgos cubiertos · 2 controles · 1 mutantes detectados · 1 riesgos fuera de cobertura",
  );
  expect(text).toContain(`/blob/${revision}/docs/compliance/como-auditar.md`);
  expect(text).toContain("Resultado rojo");
});
