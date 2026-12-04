import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";
import { PACKAGE } from "./support.js";

const authorities = {
  "cli.ts": {
    "node:process": ["argv", "cwd", "exit", "stderr"],
    "node:util": ["parseArgs"],
    "@modelcontextprotocol/server/stdio": ["StdioServerTransport"],
    "./index.js": ["createDiagnosticServer"],
  },
  "diagnose.ts": {
    "node:fs": ["closeSync", "constants", "fstatSync", "lstatSync", "openSync", "readSync", "realpathSync"],
    "node:path": ["basename", "isAbsolute", "join", "relative", "sep"],
  },
  "index.ts": {
    "node:fs": ["readFileSync"],
    "./invocation-log.js": ["bindInvocationLog"],
    "@modelcontextprotocol/server": ["Server", "Tool"],
    "./diagnose.js": ["diagnoseInstallation", "resolveProjectDirectory"],
    "./catalogue.js": ["catalogue"],
    "./template.js": ["bindTemplate", "TEMPLATE_DIRECTORY"],
    "./webhook.js": ["canonicalWebhookUrl"],
  },
  "webhook.ts": {},
  "invocation-log.ts": {
    "node:crypto": ["randomUUID"],
    "node:fs": [
      "closeSync",
      "fstatSync",
      "constants",
      "lstatSync",
      "openSync",
      "realpathSync",
      "writeFileSync",
    ],
    "node:path": ["join"],
  },
  "catalogue.ts": {},
  "template.ts": {
    "node:fs": [
      "closeSync",
      "fstatSync",
      "mkdirSync",
      "openSync",
      "lstatSync",
      "readFileSync",
      "realpathSync",
      "rmdirSync",
      "unlinkSync",
      "writeFileSync",
      "Stats",
    ],
    "node:path": ["join"],
    "./catalogue.js": ["usesCatalogue"],
    "./diagnose.js": ["readProjectManifest"],
  },
  "capture-cli.ts": {
    "node:process": ["argv", "cwd", "exit", "stderr", "stdin", "stdout"],
    "./capture-local.js": ["captureLocal", "CaptureStatus"],
  },
  "capture-local.ts": {
    "./capture-store.js": ["captureRoot", "saveLocalSecret", "SaveStatus", "SecretVariable"],
    "./masked-terminal.js": ["readMasked", "MaskedTerminal"],
  },
  "capture-store.ts": {
    "node:child_process": ["spawnSync"],
    "node:fs": [
      "closeSync",
      "constants",
      "fchmodSync",
      "fstatSync",
      "fsyncSync",
      "ftruncateSync",
      "lstatSync",
      "mkdirSync",
      "openSync",
      "readSync",
      "realpathSync",
      "rmdirSync",
      "writeSync",
      "Stats",
    ],
    "node:path": ["join"],
    "node:process": ["env", "platform"],
    "node:util": ["parseEnv"],
  },
  "masked-terminal.ts": { "node:tty": ["ReadStream"] },
} satisfies Record<string, Record<string, string[]>>;

const forbidden = new Set([
  "process",
  "globalThis",
  "global",
  "require",
  "module",
  "eval",
  "Function",
  "fetch",
  "WebSocket",
  "XMLHttpRequest",
  "Bun",
  "Deno",
  "getBuiltinModule",
  "loadEnvFile",
]);

test("limits each production module to its declared authorities", () => {
  const root = join(PACKAGE, "src");
  const files = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.[cm]?[tj]s$/.test(file))
    .sort();
  expect(files).toEqual(Object.keys(authorities).sort());
  for (const file of Object.keys(authorities) as (keyof typeof authorities)[]) {
    const source = ts.createSourceFile(
      file,
      readFileSync(join(root, file), "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const imported: Record<string, string[]> = {};
    function check(node: ts.Node): void {
      if (ts.isImportDeclaration(node)) {
        const { moduleSpecifier, importClause } = node;
        if (!ts.isStringLiteral(moduleSpecifier)) throw new Error("An import must name its dependency");
        const bindings = importClause?.namedBindings;
        expect(importClause?.name, file).toBeUndefined();
        expect(bindings && ts.isNamedImports(bindings), file).toBe(true);
        if (bindings && ts.isNamedImports(bindings)) {
          const names = (imported[moduleSpecifier.text] ??= []);
          for (const item of bindings.elements) names.push((item.propertyName ?? item.name).text);
        }
      }
      if (ts.isExportDeclaration(node)) expect(node.moduleSpecifier, file).toBeUndefined();
      expect(ts.isImportEqualsDeclaration(node), file).toBe(false);
      expect(node.kind, file).not.toBe(ts.SyntaxKind.ImportKeyword);
      if (ts.isIdentifier(node)) expect(forbidden.has(node.text), `${file}: ${node.text}`).toBe(false);
      ts.forEachChild(node, check);
    }
    check(source);
    for (const names of Object.values(imported)) names.sort();
    const allowed = Object.fromEntries(
      Object.entries(authorities[file] as Record<string, string[]>).map(([moduleName, names]) => [
        moduleName,
        [...names].sort(),
      ]),
    );
    expect(imported, file).toEqual(allowed);
  }
});
