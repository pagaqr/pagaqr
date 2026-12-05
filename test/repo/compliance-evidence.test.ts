import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempDisposableSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, posix, relative, sep } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";
import { auditResultLabel, readAuditCatalogue, requirementKey } from "./support/audit-catalogue.js";
import type { AuditRequirement } from "./support/audit-catalogue.js";

const frameworks = new Set(["vitest", "node:test", "@playwright/test"]);
const declarations = new Set(["test", "it"]);
const projectFixtures = new Set(["apps/demo/e2e/support/fixture.js"]);
const modifiers = new Set(["concurrent", "sequential", "each", "for"]);

function declaredTests(file: string, source: string): ReadonlyMap<string, ReadonlySet<number>> {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const imported = new Set<string>();
  const namespaces = new Set<string>();
  for (const statement of tree.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;

    const dependency = statement.moduleSpecifier.text;
    const fixture =
      dependency.startsWith(".") && projectFixtures.has(posix.join(posix.dirname(file), dependency));
    if (!frameworks.has(dependency) && !fixture) continue;
    const clause = statement.importClause;
    if (!clause || clause.isTypeOnly) continue;
    if (statement.moduleSpecifier.text === "node:test" && clause.name) imported.add(clause.name.text);
    const bindings = clause.namedBindings;
    if (!bindings) continue;
    if (ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text);
    else {
      for (const item of bindings.elements) {
        if (!item.isTypeOnly && declarations.has((item.propertyName ?? item.name).text)) {
          imported.add(item.name.text);
        }
      }
    }
  }

  function isTest(expression: ts.Expression): boolean {
    if (ts.isIdentifier(expression)) return imported.has(expression.text);
    if (ts.isCallExpression(expression)) return isTest(expression.expression);
    if (!ts.isPropertyAccessExpression(expression)) return false;
    const target = expression.expression;
    if (ts.isIdentifier(target) && namespaces.has(target.text)) {
      return declarations.has(expression.name.text);
    }
    return modifiers.has(expression.name.text) && isTest(target);
  }

  const names = new Map<string, Set<number>>();
  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node) && node.arguments.length >= 2 && isTest(node.expression)) {
      const title = node.arguments[0];
      if (title && ts.isStringLiteralLike(title)) {
        const line = tree.getLineAndCharacterOfPosition(title.getStart(tree)).line + 1;
        const lines = names.get(title.text) ?? new Set<number>();
        lines.add(line);
        names.set(title.text, lines);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return names;
}

function listedEvidence(value: unknown): readonly unknown[] {
  if (!Array.isArray(value) || value.length === 0)
    throw new Error("Evidence must have at least one reference");
  return value;
}

function checkEvidence(
  root: string,
  registry: string,
  tracked: ReadonlySet<string>,
  published: readonly string[] = [],
): ReadonlyMap<number, string> {
  const entries = listedEvidence(JSON.parse(readFileSync(join(root, registry), "utf8")) as unknown);
  const realRoot = realpathSync(root);
  const sources = new Map<string, { lines: number; names: ReadonlyMap<string, ReadonlySet<number>> }>();
  const issues: string[] = [];
  const catalogue = new Set<string>();
  const positions = new Map<number, string>();
  for (const [index, entry] of entries.entries()) {
    try {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        throw new Error("Invalid evidence reference");
      }
      const reference = entry as Record<string, unknown>;
      const file = reference["archivo"];
      const line = reference["línea"] ?? reference["linea"];
      const name = reference["test_name"];
      if (typeof file !== "string" || !file || file !== posix.normalize(file) || !tracked.has(file)) {
        throw new Error(
          "Evidence path is not tracked: " + (typeof file === "string" ? file : "[invalid path]"),
        );
      }
      let source = sources.get(file);
      if (!source) {
        const path = join(realRoot, file);
        if (!existsSync(path)) throw new Error("Evidence file does not exist: " + file);
        const actual = realpathSync(path);
        const inside = relative(realRoot, actual);
        if (
          !inside ||
          inside === ".." ||
          inside.startsWith(".." + sep) ||
          isAbsolute(inside) ||
          !statSync(actual).isFile()
        ) {
          throw new Error("Evidence path is outside the tracked files: " + file);
        }
        const text = readFileSync(actual, "utf8");
        const lines = text ? text.replace(/\r?\n$/, "").split(/\r\n|\n/).length : 0;
        source = { lines, names: declaredTests(file, text) };
        sources.set(file, source);
      }

      if (
        line !== undefined &&
        (typeof line !== "number" || !Number.isSafeInteger(line) || line < 1 || line > source.lines)
      ) {
        throw new Error("Evidence line is outside the file: " + file);
      }
      if (name === null || name === undefined) continue;
      if (typeof name !== "string" || name.trim() === "") throw new Error("Invalid test name in " + file);
      const declarationsAt = source.names.get(name);
      if (!declarationsAt) throw new Error("Unknown test " + name + " in " + file);
      if (typeof line !== "number" || !declarationsAt.has(line)) {
        throw new Error("Evidence line does not declare " + name + " in " + file);
      }
      const key = JSON.stringify([file, line, name]);
      catalogue.add(key);
      positions.set(index, key);
    } catch (cause) {
      issues.push(cause instanceof Error ? cause.message : "Unrecognized evidence error");
    }
  }
  if (issues.length > 0) throw new Error(issues.join("\n"));
  const missing = new Set<string>();
  for (const document of published) {
    for (const key of namedCitations(document)) {
      if (!catalogue.has(key)) missing.add(key);
    }
  }
  if (missing.size > 0) {
    throw new Error("Named citation missing in published evidence: " + [...missing].join(", "));
  }
  return positions;
}

function namedCitations(document: string): readonly string[] {
  const citation = /`([^`\r\n:]+):(\d+)` +«([^»\r\n]+)»/g;
  return [...document.matchAll(citation)].flatMap(([, file, line, name]) =>
    file && line && name ? [JSON.stringify([file, Number(line), name.replaceAll("\\|", "|")])] : [],
  );
}

interface PublishedRow {
  readonly resultado: string;
  readonly pruebas: readonly number[];
}

type PublishedRows = Readonly<Record<string, Readonly<Record<string, PublishedRow>>>>;

function checkPublishedRows(
  documents: ReadonlyMap<string, string>,
  requirements: PublishedRows,
  citations: ReadonlyMap<number, string>,
): void {
  for (const [file, document] of documents) {
    const expectedRows = new Map(Object.entries(requirements[file] ?? {}));
    const section = document.split(/^## Matriz\r?$/m)[1] ?? "";
    for (const line of section.split(/\r?\n/)) {
      if (!line.startsWith("| ") || !line.endsWith(" |")) continue;
      const [id, , , result, evidence] = line.slice(2, -2).split(" | ");
      if (!id || id === "Requisito" || id === "---" || !result || evidence === undefined) continue;
      const expected = expectedRows.get(id);
      const actual = namedCitations(evidence);
      if (expected === undefined && actual.length === 0) continue;
      const expectedCitations = expected?.pruebas.map((index) => citations.get(index));
      if (
        !expectedCitations?.length ||
        expectedCitations.includes(undefined) ||
        result !== expected?.resultado ||
        JSON.stringify(actual) !== JSON.stringify(expectedCitations)
      ) {
        throw new Error("Published row differs from its evidence: " + file + " / " + id);
      }
      expectedRows.delete(id);
    }
    if (expectedRows.size > 0) throw new Error("Missing published rows in " + file);
  }
  for (const file of Object.keys(requirements)) {
    if (!documents.has(file)) throw new Error("Missing published matrix: " + file);
  }
}

function fixture(root: string) {
  const file = "test-example.test.ts";
  writeFileSync(
    join(root, file),
    [
      'import { describe, test as scenario } from "vitest";',
      'describe("a suite only", () => scenario("keeps a declared payment", () => {}));',
      '// scenario("appears only in a comment", () => {});',
    ].join("\n") + "\n",
  );
  return {
    file,
    verify: (refs: readonly unknown[], trackedNames = [file], published: readonly string[] = []) => {
      const inventory = "evidencia.json";
      writeFileSync(join(root, inventory), JSON.stringify(refs));
      checkEvidence(root, inventory, new Set(trackedNames), published);
    },
  };
}

test("rejects evidence for an absent exact test declaration", () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), "pagaqr-evidence-"));
  const { file, verify } = fixture(temp.path);
  expect(() => verify([{ archivo: file, línea: 2, test_name: "keeps a declared payment" }])).not.toThrow();
  for (const test_name of ["keeps a declared", "a suite only", "appears only in a comment"]) {
    expect(() => verify([{ archivo: file, línea: 2, test_name }])).toThrow("Unknown test " + test_name);
  }
});

test("rejects evidence with a missing path, a removed path, or a line outside the file", () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), "pagaqr-evidence-"));
  const { file, verify } = fixture(temp.path);
  expect(() => verify([{ archivo: file, linea: 3 }])).not.toThrow();
  expect(() => verify([{ archivo: file, linea: 4 }])).toThrow("Evidence line is outside the file");
  expect(() => verify([{ archivo: file }], [])).toThrow("Evidence path is not tracked");
  expect(() => verify([{ archivo: "missing.ts" }], ["missing.ts"])).toThrow("Evidence file does not exist");
});

test("requires the exact declaration line even if the cited line exists", () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), "pagaqr-evidence-"));
  const { file, verify } = fixture(temp.path);
  const test_name = "keeps a declared payment";
  expect(() => verify([{ archivo: file, línea: 2, test_name }])).not.toThrow();
  expect(() => verify([{ archivo: file, línea: 3, test_name }])).toThrow("Evidence line does not declare");
});

test("recognizes a test declared through the demo Playwright fixture", () => {
  const source = [
    'import { test as run } from "./support/fixture.js";',
    'run("shows the buyer the test account notice", () => {});',
  ].join("\n");
  expect(declaredTests("apps/demo/e2e/payout.spec.ts", source)).toEqual(
    new Map([["shows the buyer the test account notice", new Set([2])]]),
  );
  expect(declaredTests("tools/demo/payout.spec.ts", source).size).toBe(0);
});

test("requires named cases in the published rows to exist in the inventory", () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), "pagaqr-evidence-"));
  const { file, verify } = fixture(temp.path);
  const testName = "keeps a declared payment";
  const published = [
    "| Evidence | " +
      String.fromCharCode(96) +
      file +
      ":2" +
      String.fromCharCode(96) +
      " «" +
      testName +
      "» |",
  ];
  expect(() => verify([{ archivo: file, línea: 2, test_name: testName }], [file], published)).not.toThrow();
  expect(() => verify([{ archivo: file, línea: 2 }], [file], published)).toThrow(
    "Named citation missing in published evidence",
  );
  expect(() => verify([{ archivo: file, línea: 1 }], [file], published)).toThrow(
    "Named citation missing in published evidence",
  );
});

// It reads every cited file; under the Docker batteries of the CI it needs more than the default.
test("validates every published compliance evidence reference against the repository", () => {
  const root = join(import.meta.dirname, "..", "..");
  const tracked = new Set(
    execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0"),
  );
  const matrix = "docs/compliance/matriz/";
  const documents = new Map(
    [...tracked]
      .filter((file) => file.startsWith(matrix) && file.endsWith(".md"))
      .map((file) => [file.slice(matrix.length), readFileSync(join(root, file), "utf8")]),
  );
  const rows = JSON.parse(readFileSync(join(root, matrix, "pruebas-por-fila.json"), "utf8")) as PublishedRows;
  expect(() => {
    const citations = checkEvidence(root, matrix + "evidencia.json", tracked, [...documents.values()]);
    checkPublishedRows(documents, rows, citations);
    const direct = JSON.parse(readFileSync(join(root, matrix, "evidencia.json"), "utf8")) as DirectEvidence[];
    const inverse: unknown = JSON.parse(readFileSync(join(root, matrix, "por-archivo.json"), "utf8"));
    checkInverseEvidence(
      root,
      tracked,
      direct,
      inverse,
      readAuditCatalogue(root),
      documents.get("por-archivo.md") ?? "",
    );
  }).not.toThrow();
}, 30_000);

test("rejects an inverse index that moves, omits or invents a requirement", () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), "pagaqr-inverse-evidence-"));
  const { file } = fixture(temp.path);
  const tracked = new Set([file]);
  const forward = [{ archivo: file, requisitos: [{ marco: "asvs", id: "1.2.3" }] }];
  const valid = {
    version: 1,
    archivos: [
      {
        archivo: file,
        requisitos: [{ marco: "asvs", id: "1.2.3", resultado: "cumple", riesgos: [], evidencias: [0] }],
      },
    ],
  };
  const authority = [{ framework: "asvs", id: "1.2.3", result: "cumple", risks: [] }];
  const verify = (index: unknown) => checkInverseEvidence(temp.path, tracked, forward, index, authority);
  expect(() => verify(valid)).not.toThrow();
  expect(() => verify({ ...valid, archivos: [] })).toThrow(/Missing inverse evidence/);
  expect(() => verify({ ...valid, archivos: [{ ...valid.archivos[0], archivo: "other.ts" }] })).toThrow(
    /Inverse evidence file/,
  );
  expect(() =>
    verify({
      ...valid,
      archivos: [{ archivo: file, requisitos: [{ marco: "asvs", id: "1.2.4", evidencias: [0] }] }],
    }),
  ).toThrow(/Unexpected inverse evidence/);
});

test("rejects a changed result or risk on the same inverse requirement", () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), "pagaqr-inverse-metadata-"));
  const { file } = fixture(temp.path);
  const tracked = new Set([file]);
  const key = { marco: "asvs", id: "1.2.3" };
  const direct = [{ archivo: file, requisitos: [key] }];
  const authority = [{ framework: "asvs", id: "1.2.3", result: "cumple", risks: ["pq-07"] }];
  const requirement = { ...key, resultado: "cumple", riesgos: ["PQ-" + "07"], evidencias: [0] };
  const check = (value: typeof requirement) =>
    checkInverseEvidence(
      temp.path,
      tracked,
      direct,
      { version: 1, archivos: [{ archivo: file, requisitos: [value] }] },
      authority,
    );
  expect(() => check(requirement)).not.toThrow();
  expect(() => check({ ...requirement, resultado: "parcial" })).toThrow(
    /Inverse requirement metadata differs/,
  );
  expect(() => check({ ...requirement, riesgos: [] })).toThrow(/Inverse requirement metadata differs/);
});

test("rejects a changed result in the human-readable inverse trace", () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), "pagaqr-inverse-readable-"));
  const { file } = fixture(temp.path);
  const req = { marco: "asvs", id: "1.2.3" };
  const direct = [{ archivo: file, requisitos: [req] }];
  const autoridad = [{ framework: "asvs", id: "1.2.3", result: "cumple", risks: [] }];
  const inverse = {
    version: 1,
    archivos: [
      { archivo: file, requisitos: [{ ...req, resultado: "cumple", riesgos: [], evidencias: [0] }] },
    ],
  };
  const markdown = (result: string) =>
    `| [\`${file}\`](../../../${file}) | [ASVS](asvs.md) · \`1.2.3\` · ${result} · — |`;
  const check = (result: string) =>
    checkInverseEvidence(temp.path, new Set([file]), direct, inverse, autoridad, markdown(result));
  expect(() => check("Cumple")).not.toThrow();
  expect(() => check("Parcial")).toThrow(/Human-readable inverse evidence differs/);
});

interface RequirementLink {
  readonly marco: string;
  readonly id: string;
}

interface DirectEvidence {
  readonly archivo: string;
  readonly requisitos: readonly RequirementLink[];
}

interface InverseFile {
  readonly archivo: string;
  readonly requisitos: readonly (RequirementLink & {
    evidencias: number[];
    resultado: string;
    riesgos: string[];
  })[];
}

function isEvidenceList<T>(value: readonly T[] | undefined): value is readonly T[] {
  return Array.isArray(value);
}

function checkInverseEvidence(
  root: string,
  tracked: ReadonlySet<string>,
  direct: readonly DirectEvidence[],
  raw: unknown,
  authority: readonly AuditRequirement[],
  markdown?: string,
): void {
  const index = raw as {
    version?: unknown;
    archivos?: readonly InverseFile[];
  } | null;
  if (index?.version !== 1 || !isEvidenceList(index.archivos))
    throw new Error("Invalid inverse evidence index");
  const catalogue = new Map(authority.map((item) => [requirementKey(item.framework, item.id), item]));
  const key = (file: string, requirement: RequirementLink, position: number) =>
    JSON.stringify([file, requirement.marco, requirement.id, position]);
  const remaining = new Set<string>();
  for (const [position, ref] of direct.entries()) {
    if (!isEvidenceList(ref.requisitos) || ref.requisitos.length === 0) {
      throw new Error("Evidence has no requirement links: " + ref.archivo);
    }
    for (const requirement of ref.requisitos) remaining.add(key(ref.archivo, requirement, position));
  }
  const files = new Set<string>();
  for (const entry of index.archivos) {
    const file: string = entry.archivo;
    if (!tracked.has(file) || files.has(file) || !existsSync(join(root, file))) {
      throw new Error("Inverse evidence file is absent or duplicated: " + file);
    }
    files.add(file);
    if (!isEvidenceList(entry.requisitos) || !entry.requisitos.length) {
      throw new Error("Inverse evidence file has no requirements: " + file);
    }
    const requirements = new Set<string>();
    for (const requirement of entry.requisitos) {
      const id = requirementKey(requirement.marco, requirement.id);
      const source = catalogue.get(id);
      if (!source) throw new Error("Unexpected inverse evidence: " + file + " / " + id);
      if (
        requirement.resultado !== source.result ||
        !isEvidenceList(requirement.riesgos) ||
        JSON.stringify(requirement.riesgos.map((risk) => risk.toLowerCase()).sort()) !==
          JSON.stringify([...source.risks].sort())
      ) {
        throw new Error("Inverse requirement metadata differs: " + file + " / " + id);
      }
      if (requirements.has(id) || !isEvidenceList(requirement.evidencias) || !requirement.evidencias.length) {
        throw new Error("Invalid inverse evidence for " + file + " / " + id);
      }
      requirements.add(id);
      for (const position of requirement.evidencias) {
        if (!remaining.delete(key(file, requirement, position))) {
          throw new Error("Unexpected inverse evidence: " + file + " / " + id + " / " + String(position));
        }
      }
    }
  }
  if (remaining.size) throw new Error("Missing inverse evidence: " + ([...remaining][0] ?? ""));
  if (markdown !== undefined) checkInverseMarkdown(markdown, index.archivos);
}

function checkInverseMarkdown(markdown: string, files: readonly InverseFile[]): void {
  const metadata = (framework: string, id: string, result: string | undefined, risks: string) =>
    JSON.stringify([framework, id, result, risks]);
  const expected = new Map(
    files.map(({ archivo, requisitos }) => [
      archivo,
      requisitos
        .map((row) =>
          metadata(row.marco, row.id, auditResultLabel(row.resultado), row.riesgos.join(", ") || "—"),
        )
        .sort(),
    ]),
  );
  const invalid = (file: string) => new Error("Human-readable inverse evidence differs: " + file);
  for (const line of markdown.split(/\r?\n/)) {
    if (!line.startsWith("| [`") || !line.endsWith(" |")) continue;
    const [fileCell, evidence] = line.slice(2, -2).split(" | ");
    const match = /^\[`([^`]+)`\]\(\.\.\/\.\.\/\.\.\/([^)]+)\)$/.exec(fileCell ?? "");
    const file = match?.[1];
    const encoded = match?.[2];
    if (!file || !encoded || decodeURIComponent(encoded) !== file || evidence === undefined)
      throw invalid(file ?? "");
    const actual = evidence
      .split("<br>")
      .flatMap((group) => {
        const marker = ".md) · ";
        const end = group.indexOf(marker);
        const start = group.lastIndexOf("](", end);
        if (start === -1 || end === -1) throw invalid(file);
        const framework = group.slice(start + 2, end);
        return group
          .slice(end + marker.length)
          .split(" / ")
          .map((cell) => {
            const [id, result, risks, extra] = cell.split(" · ");
            if (!id?.startsWith("`") || !id.endsWith("`") || !result || !risks || extra !== undefined) {
              throw invalid(file);
            }
            return metadata(framework, id.slice(1, -1), result, risks);
          });
      })
      .sort();
    if (JSON.stringify(actual) !== JSON.stringify(expected.get(file))) throw invalid(file);
    expected.delete(file);
  }
  if (expected.size > 0) throw invalid([...expected.keys()][0] ?? "");
}
