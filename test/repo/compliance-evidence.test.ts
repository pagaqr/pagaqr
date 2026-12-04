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
const modifiers = new Set(["concurrent", "sequential", "each", "for"]);

function declaredTests(file: string, source: string): ReadonlySet<string> {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const imported = new Set<string>();
  const namespaces = new Set<string>();
  for (const statement of tree.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      !frameworks.has(statement.moduleSpecifier.text)
    )
      continue;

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
  if (!Array.isArray(value)) throw new Error("Evidence must contain an array of references");
  return value;
}

function checkEvidence(root: string, registry: string, tracked: ReadonlySet<string>): void {
  const entries = listedEvidence(JSON.parse(readFileSync(join(root, registry), "utf8")) as unknown);
  const realRoot = realpathSync(root);
  const sources = new Map<string, { lines: number; names: ReadonlySet<string> }>();
  for (const entry of entries) {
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
    verify: (refs: readonly unknown[], trackedNames = [file]) => {
      const inventory = "evidencia.json";
      writeFileSync(join(root, inventory), JSON.stringify(refs));
      checkEvidence(root, inventory, new Set(trackedNames));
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
