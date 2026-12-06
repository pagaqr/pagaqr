import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { registrySignatureEvidence } from "../../tools/registry-signature-evidence.js";

const lock = Buffer.from("locked dependencies");
const signatures = { audited: 2, verified: 2, invalid: [], missing: [] };

test("binds the verification decision to the lockfile and signature report hashes", () => {
  const audit = Buffer.from(JSON.stringify(signatures));
  expect(registrySignatureEvidence(audit, lock, 0, "fixture")).toEqual({
    decision: "accepted",
    sourceRevision: "fixture",
    lockfileSha256: createHash("sha256").update(lock).digest("hex"),
    auditSha256: createHash("sha256").update(audit).digest("hex"),
    ...{ audited: 2, verified: 2, missing: 0, invalid: 0 },
  });
});

test("blocks missing, invalid, empty and unsuccessful audits", () => {
  for (const [audit, code] of [
    ["{}", 0],
    [JSON.stringify({ ...signatures, audited: 0, verified: 0 }), 0],
    [JSON.stringify({ ...signatures, missing: ["unsigned"] }), 0],
    [JSON.stringify({ ...signatures, invalid: ["invalid"] }), 0],
    [JSON.stringify(signatures), 1],
  ] as const) {
    expect(registrySignatureEvidence(Buffer.from(audit), lock, code).decision).toBe("blocked");
  }
});

test("runs the signature decision before installing and archives its positive or negative result", () => {
  const workflow = parse(
    readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8"),
  ) as {
    jobs: {
      lint: { steps: { id?: string; run?: string; if?: string; with?: { path?: string } }[] };
      required: { needs: string[] };
    };
  };
  const steps = workflow.jobs.lint.steps;
  const audit = steps.findIndex(({ id }) => id === "registry-signatures");
  expect(audit).toBeGreaterThan(-1);
  expect(steps[audit]?.run).toContain("pnpm audit signatures --registry=https://registry.npmjs.org --json");
  expect(steps[audit]?.run).toContain("node tools/registry-signature-evidence.ts");
  expect(steps[audit]?.run).toContain('"$audit_status"');
  expect(audit).toBeLessThan(steps.findIndex(({ run }) => run === "pnpm install --frozen-lockfile"));
  expect(steps[audit + 1]?.if).toContain("steps.registry-signatures.outcome != 'skipped'");
  expect(steps[audit + 1]?.with?.path).toContain("registry-signature-evidence.json");
  expect(workflow.jobs.required.needs).toContain("lint");
});
