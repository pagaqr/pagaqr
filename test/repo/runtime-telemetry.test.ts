import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";

const ROOT = join(import.meta.dirname, "../..");
const SINKS = new Set(["apps/demo/src/pagaqr/telemetry.ts"]);

function sources(folder: string): string[] {
  return readdirSync(join(ROOT, folder), { withFileTypes: true }).flatMap((entry) => {
    const name = folder + "/" + entry.name;
    return entry.isDirectory() ? sources(name) : /\.tsx?$/.test(name) ? [name] : [];
  });
}

function loggingCalls(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(join(ROOT, file), "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const calls: string[] = [];
  function collect(node: ts.Node) {
    if (ts.isCallExpression(node)) {
      const access = node.expression.getText(source).replace(/\s+/g, "");
      const normal = access.replace(/\[["']([a-zA-Z]+)["']\]/g, ".$1").replace(/^globalThis\./, "");
      if (/^(console\.(?:log|info|warn|error|debug)|process\.(?:stdout|stderr)\.write)$/.test(normal))
        calls.push(file + ":" + String(source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1));
    }
    ts.forEachChild(node, collect);
  }
  collect(source);
  return calls;
}

test("keeps store and SDK logging on their declared output channel", () => {
  const all = ["apps/demo/src", "packages/pagaqr/src"].flatMap(sources);
  expect(all.length).toBeGreaterThan(0);
  expect(all.filter((name) => !SINKS.has(name)).flatMap(loggingCalls)).toEqual([]);
  expect(loggingCalls("apps/demo/src/pagaqr/telemetry.ts")).toHaveLength(2);
});
