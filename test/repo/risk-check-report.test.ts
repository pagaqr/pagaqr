import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { renderRiskReport, requireCheckoutRevision } from "../../tools/risk-check/report.js";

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
