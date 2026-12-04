import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { loadManifest } from "../../packages/check/src/manifest/index.js";
import type { CheckManifest } from "../../packages/check/src/manifest/index.js";
import { assertTestsEnabled } from "../../packages/check/src/manifest/test-source.js";

const ROOT = join(import.meta.dirname, "../..");
const MATRIX = "docs/security/matriz-de-riesgos.md";
const REQUIREMENTS = "docs/security/requisitos-por-riesgo.json";

interface Requirement {
  framework: string;
  id: string;
  risks: string[];
}

function requirementCells(
  known: ReadonlySet<string>,
  requirements: readonly Requirement[],
): Map<string, string> {
  const seen = new Set<string>();
  const groups = new Map<string, Map<string, string[]>>();
  for (const { framework, id, risks } of requirements) {
    const key = `${framework}:${id}`;
    if (!/^[a-z0-9.-]+$/.test(framework) || !id || seen.has(key) || !Array.isArray(risks) || !risks.length) {
      throw new Error(`Invalid requirement reference: ${key}`);
    }
    seen.add(key);
    for (const risk of risks) {
      if (!known.has(risk)) throw new Error(`Unknown risk ${risk} referenced by ${key}`);
      const frameworks = groups.get(risk) ?? new Map<string, string[]>();
      const ids = frameworks.get(framework) ?? [];
      ids.push(id);
      frameworks.set(framework, ids);
      groups.set(risk, frameworks);
    }
  }
  return new Map(
    [...groups].map(([risk, frameworks]) => [
      risk,
      [...frameworks]
        .map(
          ([framework, ids]) =>
            `[${framework}](../compliance/matriz/${framework}.md) ` + ids.map((id) => `\`${id}\``).join(", "),
        )
        .join(" · "),
    ]),
  );
}

function publishedRequirements(): Requirement[] {
  const data = JSON.parse(readFileSync(join(ROOT, REQUIREMENTS), "utf8")) as {
    version: number;
    requirements: Requirement[];
  };
  expect(data.version).toBe(1);
  expect(data.requirements.length).toBeGreaterThan(0);
  return data.requirements;
}

function verifyMatrix(matrix: string, manifest: CheckManifest, requirements: readonly Requirement[]): void {
  const rows = new Map<string, string[]>();
  for (const line of matrix.split(/\r?\n/)) {
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((part) => part.trim());
    const id = cells[0]?.toLowerCase();
    if (!id || !/^pq-\d{2}$/.test(id)) continue;
    if (cells.length !== 6 || rows.has(id)) throw new Error(`Invalid risk matrix row: ${id}`);
    rows.set(id, cells);
  }
  expect([...rows.keys()]).toEqual(
    Array.from({ length: 55 }, (_, index) => "pq-" + String(index + 1).padStart(2, "0")),
  );
  const covered = new Map(manifest.controls.map((control) => [control.id, control]));
  const excluded = new Map(manifest.notCovered.map((risk) => [risk.id, risk.reason]));
  expect([...covered.keys(), ...excluded.keys()].sort()).toEqual([...rows.keys()]);
  const cited = requirementCells(new Set(rows.keys()), requirements);
  for (const [id, [, references, scope, testLink, mutantLink, requirementsCell]] of rows) {
    expect(requirementsCell, id).toBe(cited.get(id) ?? "—");
    if (scope?.startsWith("Fuera de cobertura. ")) {
      expect(scope, id).toBe("Fuera de cobertura. " + excluded.get(id));
      expect(testLink, id).toBe("—");
      expect(mutantLink, id).toBe("—");
      continue;
    }
    const control = covered.get(id);
    expect(control, id).toBeDefined();
    if (!control) throw new Error(`Missing executable control: ${id}`);
    expect(references, id).toBe(control.references.join(", "));
    expect(testLink, id).toBe(`[${control.test.name}](../../${control.test.path})`);
    expect(mutantLink, id).toBe(`[Receta](../../${control.mutant.path})`);
    const code = readFileSync(join(ROOT, control.test.path), "utf8");
    assertTestsEnabled(control.test.path, code, control.test.name);
  }
}

test("maps all published risks to their coverage decision and executable proof", () => {
  verifyMatrix(readFileSync(join(ROOT, MATRIX), "utf8"), loadManifest(ROOT), publishedRequirements());
});

test("rejects an omitted control even when the remaining controls match the inventory", () => {
  const matrix = readFileSync(join(ROOT, MATRIX), "utf8");
  const manifest = loadManifest(ROOT);
  expect(() =>
    verifyMatrix(matrix, { ...manifest, controls: manifest.controls.slice(1) }, publishedRequirements()),
  ).toThrow();
});

test("rejects a requirement that cites a risk absent from the matrix", () => {
  const known = new Set(["pq-01"]);
  const row = { framework: "asvs-5.0.0", id: "16.5.3", risks: ["pq-02"] };
  expect(() => requirementCells(known, [row])).toThrow(/Unknown risk pq-02/);
});

test("refuses a test citation that names no executable test", () => {
  const source =
    'import { describe, test } from "vitest";\n' +
    'describe("receipt", () => { test("cites the payment", () => {}); });';
  expect(() => assertTestsEnabled("receipt.test.ts", source, "receipt > cites the payment")).not.toThrow();
  expect(() => assertTestsEnabled("receipt.test.ts", source, "cites the payment")).toThrow(/exactly one/);
  expect(() => assertTestsEnabled("receipt.test.ts", source, "receipt > misses the payment")).toThrow(
    /exactly one/,
  );
});
