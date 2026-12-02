import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

function isDateReference(node: ts.Node): node is ts.Expression {
  if (ts.isPropertyAccessExpression(node)) return node.name.text === "Date";
  if (ts.isElementAccessExpression(node))
    return ts.isStringLiteralLike(node.argumentExpression) && node.argumentExpression.text === "Date";
  return (
    ts.isIdentifier(node) &&
    node.text === "Date" &&
    !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node)
  );
}

function isConversion(date: ts.Expression): boolean {
  let operand = date;
  let parent = operand.parent;
  while (
    ts.isParenthesizedExpression(parent) ||
    ts.isAsExpression(parent) ||
    ts.isNonNullExpression(parent) ||
    ts.isSatisfiesExpression(parent) ||
    ts.isTypeAssertionExpression(parent)
  ) {
    operand = parent;
    parent = operand.parent;
  }
  if (ts.isNewExpression(parent)) {
    return (
      parent.expression === operand &&
      (parent.arguments?.length ?? 0) > 0 &&
      parent.arguments?.every((arg) => !ts.isSpreadElement(arg)) === true
    );
  }
  if (ts.isPropertyAccessExpression(parent) && parent.expression === operand) {
    return parent.name.text === "parse" || parent.name.text === "UTC";
  }
  if (
    ts.isElementAccessExpression(parent) &&
    parent.expression === operand &&
    ts.isStringLiteralLike(parent.argumentExpression)
  ) {
    return parent.argumentExpression.text === "parse" || parent.argumentExpression.text === "UTC";
  }
  return false;
}

export function wallClockReads(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const reads: string[] = [];
  function visit(node: ts.Node): void {
    if (
      ts.isTypeNode(node) ||
      (ts.isImportDeclaration(node) && node.importClause?.isTypeOnly) ||
      (ts.isImportSpecifier(node) && node.isTypeOnly) ||
      (ts.isExportDeclaration(node) && node.isTypeOnly)
    )
      return;
    if (isDateReference(node) && !isConversion(node)) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      reads.push(`${file}:${line + 1}: ${node.getText(source)}`);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return reads;
}

export function scanSdkClockBoundary(src: string): string[] {
  const clock = join("adapters", "clock", "index.ts");
  // Every source file, whatever folder it lives in: a folder added later is walked too.
  const files = readdirSync(src, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.[cm]?[jt]sx?$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
  return files
    .filter((file) => file !== join(src, clock))
    .flatMap((file) => wallClockReads(file, readFileSync(file, "utf8")));
}
