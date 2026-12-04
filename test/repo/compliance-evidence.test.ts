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

const frameworks = new Set(["vitest", "node:test", "@playwright/test"]);
const declarations = new Set(["test", "it"]);
const projectFixtures = new Set(["apps/demo/e2e/support/fixture.js"]);
const modifiers = new Set(["concurrent", "sequential", "each", "for"]);

function declaredTests(file: string, source: string): ReadonlySet<string> {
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

  const names = new Set<string>();
  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node) && node.arguments.length >= 2 && isTest(node.expression)) {
      const title = node.arguments[0];
      if (title && ts.isStringLiteralLike(title)) names.add(title.text);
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
): void {
  const entries = listedEvidence(JSON.parse(readFileSync(join(root, registry), "utf8")) as unknown);
  const realRoot = realpathSync(root);
  const sources = new Map<string, { lines: number; names: ReadonlySet<string> }>();
  const issues: string[] = [];
  const catalogue = new Set<string>();
  for (const entry of entries) {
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
      const { names } = source;
      if (!names.has(name)) throw new Error("Unknown test " + name + " in " + file);
      catalogue.add(JSON.stringify([file, line, name]));
    } catch (cause) {
      issues.push(cause instanceof Error ? cause.message : "Unrecognized evidence error");
    }
  }
  if (issues.length > 0) throw new Error(issues.join("\n"));
  const missing = new Set<string>();
  const citation = /`([^`\r\n:]+):(\d+)` +«([^»\r\n]+)»/g;
  for (const document of published) {
    for (const [, file, line, name] of document.matchAll(citation)) {
      if (!file || !line || !name) continue;
      const key = JSON.stringify([file, Number(line), name.replaceAll("\\|", "|")]);
      if (!catalogue.has(key)) missing.add(key);
    }
  }
  if (missing.size > 0) {
    throw new Error("Named citation missing in published evidence: " + [...missing].join(", "));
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

test("recognizes a test declared through the demo Playwright fixture", () => {
  const source = [
    'import { test as run } from "./support/fixture.js";',
    'run("shows the buyer the test account notice", () => {});',
  ].join("\n");
  expect(declaredTests("apps/demo/e2e/payout.spec.ts", source)).toEqual(
    new Set(["shows the buyer the test account notice"]),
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

test("validates every published compliance evidence reference against the repository", () => {
  const root = join(import.meta.dirname, "..", "..");
  const tracked = new Set(
    execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0"),
  );
  const matrix = "docs/compliance/matriz/";
  const published = [...tracked]
    .filter((file) => file.startsWith(matrix) && file.endsWith(".md"))
    .map((file) => readFileSync(join(root, file), "utf8"));
  checkEvidence(root, matrix + "evidencia.json", tracked, published);
});
