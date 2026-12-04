import ts from "typescript";
import { CheckDiagnostic } from "./files.js";

const TEST_APIS = new Set(["test", "it", "describe", "suite"]);
const DISABLED = new Set(["skip", "only", "todo", "fails", "skipIf", "runIf"]);

export function assertTestsEnabled(file: string, source: string, caseName?: string): void {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.ESNext, true);
  const functions = new Set(TEST_APIS);
  const suiteFunctions = new Set(["describe", "suite"]);
  const namespaces = new Set<string>();

  for (const statement of tree.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.moduleSpecifier.text !== "vitest"
    )
      continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings) continue;
    if (ts.isNamespaceImport(bindings)) {
      namespaces.add(bindings.name.text);
      continue;
    }
    for (const specifier of bindings.elements) {
      const imported = (specifier.propertyName ?? specifier.name).text;
      if (TEST_APIS.has(imported)) functions.add(specifier.name.text);
      if (imported === "describe" || imported === "suite") suiteFunctions.add(specifier.name.text);
    }
  }

  let calls = 0;
  let exactCases = 0;
  function member(node: ts.PropertyAccessExpression | ts.ElementAccessExpression): string | undefined {
    if (ts.isPropertyAccessExpression(node)) return node.name.text;
    return ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : undefined;
  }

  function isTest(expression: ts.Expression): boolean {
    if (ts.isParenthesizedExpression(expression)) return isTest(expression.expression);
    if (ts.isIdentifier(expression)) return functions.has(expression.text);
    if (ts.isCallExpression(expression)) return isTest(expression.expression);
    if (!ts.isPropertyAccessExpression(expression) && !ts.isElementAccessExpression(expression)) return false;
    const name = member(expression);
    const target = expression.expression;
    if (ts.isIdentifier(target) && (namespaces.has(target.text) || target.text === "globalThis")) {
      return name !== undefined && TEST_APIS.has(name);
    }
    return isTest(target);
  }

  function isSuite(expression: ts.Expression): boolean {
    if (ts.isIdentifier(expression)) return suiteFunctions.has(expression.text);
    if (ts.isCallExpression(expression) || ts.isParenthesizedExpression(expression))
      return isSuite(expression.expression);
    if (!ts.isPropertyAccessExpression(expression) && !ts.isElementAccessExpression(expression)) return false;
    const name = member(expression);
    return name === "describe" || name === "suite" || isSuite(expression.expression);
  }

  function visit(node: ts.Node, suites: readonly string[] = []): void {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      isTest(node.initializer)
    ) {
      functions.add(node.name.text);
    }
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      if (isTest(node.expression)) {
        const name = member(node);
        if (name === undefined || DISABLED.has(name)) {
          const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree));
          const modifier = name ?? "[dynamic]";
          const location = `${file}:${line + 1}`;
          throw new CheckDiagnostic(`Disabled or dynamic test modifier ${modifier} in ${location}`);
        }
      }
    }
    if (ts.isCallExpression(node) && isTest(node.expression)) {
      calls++;
      const title = node.arguments[0];
      if (title && ts.isStringLiteralLike(title)) {
        const qualified = [...suites, title.text];
        if (isSuite(node.expression)) {
          ts.forEachChild(node, (child) => visit(child, qualified));
          return;
        }
        if (node.arguments.length >= 2 && qualified.join(" > ") === caseName) exactCases++;
      }
    }
    ts.forEachChild(node, (child) => visit(child, suites));
  }
  visit(tree);
  if (calls === 0) throw new CheckDiagnostic(`No executable test declarations in ${file}`);
  if (caseName !== undefined && exactCases !== 1) {
    throw new CheckDiagnostic(`Expected exactly one declared test ${caseName} in ${file}`);
  }
}
