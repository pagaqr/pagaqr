import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { loadManifest } from "../../packages/check/src/manifest/index.js";
import type { CheckManifest } from "../../packages/check/src/manifest/index.js";
import { assertTestsEnabled } from "../../packages/check/src/manifest/test-source.js";
import { isRiskList, readAuditCatalogue, requirementKey } from "./support/audit-catalogue.js";

const ROOT = join(import.meta.dirname, "../..");
const MATRIX = "docs/security/matriz-de-riesgos.md";
const REQUIREMENTS = "docs/security/requisitos-por-riesgo.json";

interface Requirement {
  framework: string;
  id: string;
  risks: readonly string[];
}

function requirementCells(
  known: ReadonlySet<string>,
  requirements: readonly Requirement[],
): Map<string, string> {
  const seen = new Set<string>();
  const groups = new Map<string, Map<string, string[]>>();
  for (const { framework, id, risks } of requirements) {
    const key = `${framework}:${id}`;
    if (!/^[a-z0-9.-]+$/.test(framework) || !id || seen.has(key) || !isRiskList(risks) || !risks.length) {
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

function verifyRequirementProjection(
  requirements: readonly Requirement[],
  authority: readonly Requirement[],
): void {
  const published = new Map(authority.map((row) => [requirementKey(row.framework, row.id), row]));
  const remaining = new Set([...published].filter(([, item]) => item.risks.length > 0).map(([key]) => key));
  for (const item of requirements) {
    const key = requirementKey(item.framework, item.id);
    const source = published.get(key);
    if (!source) throw new Error("Unknown published requirement: " + key);
    if (JSON.stringify([...item.risks].sort()) !== JSON.stringify([...source.risks].sort())) {
      throw new Error("Published risk links differ for requirement: " + key);
    }
    remaining.delete(key);
  }
  if (remaining.size) throw new Error("Missing published risk link: " + ([...remaining][0] ?? ""));
}

function verifyMatrix(
  matrix: string,
  manifest: CheckManifest,
  requirements: readonly Requirement[],
  authority: readonly Requirement[] = readAuditCatalogue(ROOT),
): void {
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
  const covered = new Map(manifest.controls.flatMap((item) => (rows.has(item.id) ? [[item.id, item]] : [])));
  const excluded = new Map(manifest.notCovered.map((risk) => [risk.id, risk.reason]));
  expect([...covered.keys(), ...excluded.keys()].sort()).toEqual([...rows.keys()]);
  verifyRequirementProjection(requirements, authority);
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
    const external = / Parte externa\. (.+)$/.exec(scope ?? "")?.[1];
    expect(external, id).toBe(control.externalReason);
    expect(references, id).toBe(control.references.join(", "));
    expect(testLink, id).toBe(`[${control.test.name}](../../${control.test.path})`);
    expect(mutantLink, id).toBe(`[Receta](../../${control.mutant.path})`);
    const code = readFileSync(join(ROOT, control.test.path), "utf8");
    assertTestsEnabled(control.test.path, code, control.test.name);
  }
}

test("maps all published risks to their coverage decision and executable proof", () => {
  const manifest = loadManifest(ROOT);
  verifyMatrix(readFileSync(join(ROOT, MATRIX), "utf8"), manifest, publishedRequirements());
  const primaryIds = new Set(manifest.controls.map(({ id }) => id).filter((id) => /^pq-\d{2}$/.test(id)));
  for (const item of manifest.controls) {
    if (primaryIds.has(item.id)) continue;
    const primary = /^(pq-\d{2})-[a-z][a-z0-9-]*$/.exec(item.id)?.[1];
    if (!primary || !primaryIds.has(primary))
      throw new Error("Additional control with no covered risk: " + item.id);
    const code = readFileSync(join(ROOT, item.test.path), "utf8");
    assertTestsEnabled(item.test.path, code, item.test.name);
  }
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

test("rejects a bogus public requirement even when the risk projections agree", () => {
  const matrix = readFileSync(join(ROOT, MATRIX), "utf8");
  const manifest = loadManifest(ROOT);
  const requirements = publishedRequirements();
  const first = requirements[0];
  if (!first) throw new Error("Missing requirement fixture");
  const bogus = { ...first, id: "nonexistent-requirement" };
  const forged = [bogus, ...requirements.slice(1)];
  const markdown = matrix.replaceAll("`" + first.id + "`", "`" + bogus.id + "`");
  expect(() => verifyMatrix(markdown, manifest, forged, requirements)).toThrow(
    /Unknown published requirement/,
  );
});

test("rejects a risk link omitted from both projections", () => {
  const matrix = readFileSync(join(ROOT, MATRIX), "utf8");
  const manifest = loadManifest(ROOT);
  const requirements = publishedRequirements();
  const shortened = requirements.slice(1);
  const known = new Set([
    ...manifest.controls.map(({ id }) => id),
    ...manifest.notCovered.map(({ id }) => id),
  ]);
  const cells = requirementCells(known, shortened);
  const markdown = matrix
    .split(/\r?\n/)
    .map((line) => {
      const id = /^\| (PQ-\d\d) \|/.exec(line)?.[1]?.toLowerCase();
      return id === undefined ? line : line.replace(/\| [^|]* \|$/, "| " + (cells.get(id) ?? "—") + " |");
    })
    .join("\n");
  expect(() => verifyMatrix(markdown, manifest, shortened, requirements)).toThrow(
    /Missing published risk link/,
  );
});

test("detects a missing external reason on a risk recorded as partially covered", () => {
  const matrix = readFileSync(join(ROOT, MATRIX), "utf8");
  const manifest = loadManifest(ROOT);
  const partial = manifest.controls.find((item) => item.externalReason !== undefined);
  if (!partial) throw new Error("Missing partial control fixture");
  const removed = { ...partial };
  delete removed.externalReason;
  const controls = manifest.controls.map((control) => (control === partial ? removed : control));
  expect(() => verifyMatrix(matrix, { ...manifest, controls }, publishedRequirements())).toThrow();
});
