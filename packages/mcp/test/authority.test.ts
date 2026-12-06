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
  const declared: Record<string, Record<string, string[]>> = {
    ...authorities,
    ...setupAuthorities,
    "index.ts": { ...authorities["index.ts"], "./setup/notice.js": ["SETUP_COMMAND", "SETUP_NOTICE"] },
  };
  const files = readdirSync(root, { recursive: true, encoding: "utf8" })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /\.[cm]?[tj]s$/.test(file))
    .sort();
  expect(files).toEqual(Object.keys(declared).sort());
  for (const [file, allowedImports] of Object.entries(declared)) {
    const source = ts.createSourceFile(
      file,
      readFileSync(join(root, file), "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const imported: Record<string, string[]> = {};
    function check(node: ts.Node, inType = false): void {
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
      if (node.kind === ts.SyntaxKind.ImportKeyword) {
        const invocation = node.parent.getText(source).replace(/\s+/g, "");
        expect(file).toBe("setup-cli.ts");
        expect(invocation).toBe('import(newURL("./setup/runtime.js",import.meta.url).href)');
      }
      const typeOnly = inType || ts.isTypeNode(node) || ts.isInterfaceDeclaration(node);
      if (!typeOnly && ts.isIdentifier(node) && forbidden.has(node.text))
        expect(hasSetupAuthority(file, node), `${file}: ${node.text}`).toBe(true);
      ts.forEachChild(node, (child) => check(child, typeOnly));
    }
    check(source);
    for (const names of Object.values(imported)) names.sort();
    const allowed = Object.fromEntries(
      Object.entries(allowedImports).map(([moduleName, names]) => [moduleName, [...names].sort()]),
    );
    expect(imported, file).toEqual(allowed);
  }
});

function hasSetupAuthority(file: string, node: ts.Identifier): boolean {
  const parent = node.parent;
  if (file === "setup-cli.ts") {
    if (node.text === "fetch") return ts.isShorthandPropertyAssignment(parent);
    return (
      node.text === "process" &&
      ts.isPropertyAccessExpression(parent) &&
      parent.expression === node &&
      ["once", "off", "exitCode"].includes(parent.name.text)
    );
  }
  if (node.text !== "fetch") return false;
  if (file === "setup/run.ts" && ts.isPropertyAssignment(parent) && parent.name === node) return true;
  return (
    ts.isPropertyAccessExpression(parent) &&
    ts.isIdentifier(parent.expression) &&
    parent.name === node &&
    ((file === "setup/run.ts" && parent.expression.text === "options") ||
      (file === "setup/verify.ts" && parent.expression.text === "context"))
  );
}

const setupAuthorities = {
  "setup-cli.ts": {
    "node:process": ["argv", "cwd", "env", "stdin", "stdout"],
    "./diagnose.js": ["resolveProjectDirectory"],
    "./masked-terminal.js": ["readMasked"],
    "./setup/database.js": ["databaseStep", "DatabaseSetup"],
    "./setup/run.js": ["runSetup"],
    "./setup/state.js": ["installationFile", "installationRefusal", "PRIVATE_FILE", "PROGRESS_FILE"],
    "./setup/steps/pey.js": ["peyStep"],
    "./setup/steps/vercel.js": ["vercelStep"],
    "./setup/store-secrets.js": ["storeSecretsStep"],
    "./setup/verify.js": ["verifyStep", "VerifyDeployment"],
  },
  "setup/database.ts": {
    "node:crypto": ["createHash", "randomBytes"],
    "./step.js": ["SetupContext", "SetupStep"],
    "./run.js": ["SetupMemory"],
  },
  "setup/notice.ts": {},
  "setup/run.ts": {
    "../webhook.js": ["canonicalWebhookUrl"],
    "./notice.js": ["SETUP_NOTICE"],
    "./terminal-guard.js": ["setupRefusal", "SetupInvocation"],
    "./step.js": ["EnvValue", "SecretName", "SetupContext", "StepStatus", "SetupStep"],
  },
  "setup/state.ts": {
    "node:crypto": ["randomUUID"],
    "node:fs": [
      "constants",
      "closeSync",
      "fstatSync",
      "lstatSync",
      "openSync",
      "readFileSync",
      "renameSync",
      "writeFileSync",
    ],
    "node:path": ["join"],
    "../capture-store.js": ["gitFileProtection", "gitIgnores", "gitWorkingTree"],
  },
  "setup/step.ts": {},
  "setup/steps/pey.ts": {
    "../../webhook.js": ["canonicalWebhookUrl"],
    "../step.js": ["SetupContext", "SetupStep", "StepStatus"],
  },
  "setup/steps/vercel.ts": {
    "node:crypto": ["createHmac"],
    "node:timers/promises": ["setTimeout"],
    "../../webhook.js": ["canonicalWebhookUrl"],
    "../step.js": ["EnvValue", "SetupContext", "SetupStep", "StepStatus"],
  },
  "setup/store-secrets.ts": {
    "node:crypto": ["randomBytes"],
    "./step.js": ["SetupContext", "SetupStep"],
    "./run.js": ["SetupMemory"],
  },
  "setup/terminal-guard.ts": { "./step.js": ["SecretName"] },
  "setup/verify.ts": {
    "node:crypto": ["createHash"],
    "../diagnose.js": ["diagnoseInstallation"],
    "./step.js": ["SetupContext", "SetupStep"],
    "./run.js": ["SetupMemory"],
  },
} satisfies Record<string, Record<string, string[]>>;
