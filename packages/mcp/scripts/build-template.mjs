import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { catalogue } from "../dist/catalogue.js";
import { SETUP_COMMAND, SETUP_NOTICE } from "../dist/setup/notice.js";

const demo = new URL("../../../apps/demo/", import.meta.url);
const root = new URL("../../../", import.meta.url);
const scripts = new URL("./", import.meta.url);
const output = new URL("../dist/next-postgres.json", import.meta.url);
const profile = catalogue.preview;
const read = (path, from) => readFileSync(new URL(path, from), "utf8");
const json = (value) => JSON.stringify(value, null, 2) + "\n";

function isStoreAsset(path) {
  if (path === "dev/prepare-database.mjs") return true;
  if (path.startsWith("src/app/vista-de-pago/")) return false;
  if (/(?:^|\/)__tests__\/|\.(?:test|spec)\.[cm]?tsx?$/.test(path)) return false;
  return (
    (path.startsWith("src/") && /\.(?:ts|tsx|css)$/.test(path)) ||
    (path.startsWith("public/products/") && path.endsWith(".svg"))
  );
}

function storeAssets() {
  const cwd = realpathSync(fileURLToPath(demo));
  const tracked = execFileSync(
    "git",
    ["ls-files", "--cached", "-z", "--", "src", "public/products", "dev/prepare-database.mjs"],
    {
      cwd,
      encoding: "utf8",
      windowsHide: true,
    },
  );
  const paths = tracked.split("\0").filter(Boolean);
  const assets = {};
  for (const path of paths.sort()) {
    if (!isStoreAsset(path)) continue;
    const file = join(cwd, path);
    if (!lstatSync(file).isFile() || realpathSync(file) !== file) {
      throw new Error("Expected a regular storefront source: " + path);
    }
    assets[path] = readFileSync(file, "utf8");
  }
  return assets;
}

const assets = storeAssets();
assets["src/pagaqr/privacy-notice.ts"] = read("next-postgres-privacy-notice.ts.txt", scripts);
const paymentConfig = "src/pagaqr/config.ts";
const readWebhookSecrets = '  const webhookSecrets = read("PEY_WEBHOOK_SECRETS", (v) => {';
const config = assets[paymentConfig];
if (config?.split(readWebhookSecrets).length !== 2)
  throw new Error("Review the storefront webhook configuration");
assets[paymentConfig] = config.replace(
  readWebhookSecrets,
  [
    "  // The terminal captures one secret for local test payments. A configured list takes precedence.",
    "  const webhookVariable =",
    '    environment === "test" && env["PEY_WEBHOOK_SECRETS"] === undefined && env["PEY_WEBHOOK_SECRET"] !== undefined',
    '      ? "PEY_WEBHOOK_SECRET"',
    '      : "PEY_WEBHOOK_SECRETS";',
    "  const webhookSecrets = read(webhookVariable, (v) => {",
  ].join("\n"),
);

const base = JSON.parse(read("tsconfig.base.json", root));
const next = JSON.parse(read("tsconfig.next.json", demo));
const manifest = {
  name: "pagaqr-next-postgres-store",
  private: true,
  type: "module",
  engines: { node: ">=24" },
  scripts: {
    dev: "next dev",
    build: "pagaqr-check verify --root . && next build",
    start: "next start",
    "db:prepare": "node --conditions=react-server dev/prepare-database.mjs",
  },
  dependencies: { ...profile.dependencies, ...profile.workspace },
  devDependencies: profile.devDependencies,
};

const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const normalized = (text) => text.replaceAll("\r\n", "\n");
const protectedFiles = Object.entries(assets).filter(
  ([path]) =>
    path !== "src/store/catalog.ts" &&
    (["src/pagaqr/", "src/store/", "src/app/api/", "src/app/pedido/"].some((prefix) =>
      path.startsWith(prefix),
    ) ||
      path === "src/proxy.ts" ||
      path === "dev/prepare-database.mjs"),
);
const expectedFiles = Object.fromEntries(
  protectedFiles.map(([path, content]) => [path, sha256(normalized(content))]),
);
const migrationDirectory = new URL("../../postgres/migrations/", import.meta.url);
const expectedMigrations = readdirSync(migrationDirectory)
  .filter((name) => /^\d{3}_[a-z0-9_]+\.sql$/.test(name))
  .sort()
  .map((name) => [name, sha256(normalized(read(name, migrationDirectory)))]);
if (expectedMigrations.length === 0) throw new Error("Expected the reviewed PostgreSQL schema");
const checkPath = "checks/payment-security.test.mjs";
const checkName = "keeps the reviewed payment and access controls in the generated store";
const testSource = [
  'import { createHash } from "node:crypto";',
  'import { readFileSync } from "node:fs";',
  'import { migrate } from "@pagaqr/postgres";',
  'import { expect, test } from "vitest";',
  "",
  'const fingerprint = (source) => createHash("sha256").update(source.replaceAll("\\r\\n", "\\n")).digest("hex");',
  "const expected = " + JSON.stringify(expectedFiles, null, 2) + ";",
  "const expectedMigrations = " + JSON.stringify(expectedMigrations, null, 2) + ";",
  "",
  "test(" + JSON.stringify(checkName) + ", async () => {",
  "  expect(Object.keys(expected).length).toBeGreaterThan(0);",
  "  for (const [path, digest] of Object.entries(expected)) {",
  '    const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");',
  "    expect(fingerprint(source), path).toBe(digest);",
  "  }",
  "",
  "  // Observe the SQL the installed adapter sends without connecting to a database.",
  "  const migrations = [];",
  "  let statements;",
  "  const client = {",
  "    on() {}, off() {}, release() {},",
  "    async query(sql, values) {",
  '      if (sql === "BEGIN") statements = [];',
  '      else if (sql === "COMMIT" || sql === "ROLLBACK") statements = undefined;',
  '      else if (sql.startsWith("INSERT INTO pagaqr_migrations ")) {',
  '        migrations.push([values?.[0], fingerprint((statements ?? []).join("\\n"))]);',
  "      } else statements?.push(sql);",
  "      return { rows: [] };",
  "    },",
  "  };",
  "  await migrate({ connect: async () => client });",
  '  expect(migrations, "SQL used by the installed PostgreSQL adapter").toEqual(expectedMigrations);',
  "});",
  "",
].join("\n");
const [mutatedFile, originalSource] = protectedFiles[0] ?? [];
if (!mutatedFile || !originalSource) throw new Error("Expected a tracked payment control in the template");
const mutantPath = "checks/payment-change.json";
const mutant = json({
  files: [checkPath, ...Object.keys(expectedFiles)],
  edits: [
    {
      path: mutatedFile,
      before: originalSource,
      after: originalSource + "\n// storefront verification contrast\n",
    },
  ],
});
const controlId = "reviewed-payment-routes";
const check = json({
  version: 1,
  controls: [
    {
      id: controlId,
      references: ["CWE-353"],
      test: { path: checkPath, name: checkName, sha256: sha256(testSource) },
      mutant: { path: mutantPath, sha256: sha256(mutant) },
    },
  ],
});
mkdirSync(new URL("../dist/", import.meta.url), { recursive: true });
writeFileSync(
  output,
  json({
    ...assets,
    "package.json": json(manifest),
    "AGENTS.md":
      "# Instalar PagaQR\n\n" +
      SETUP_NOTICE +
      "\n\nPídele a la persona que corra este comando en la raíz de la tienda:\n\n" +
      "```sh\n" +
      SETUP_COMMAND +
      "\n```\n\nConserva el Check del build y los controles de pago revisados.\n",
    ".gitattributes": "*.mjs text eol=lf\n*.json text eol=lf\n",
    "pagaqr.check.json": check,
    "pagaqr.inventory.json": json({ requiredControls: [controlId], artifacts: [checkPath, mutantPath] }),
    [checkPath]: testSource,
    [mutantPath]: mutant,
    "tsconfig.json": json({
      ...base,
      compilerOptions: { ...base.compilerOptions, ...next.compilerOptions },
      include: next.include,
      exclude: next.exclude,
    }),
    "next.config.ts":
      'import type { NextConfig } from "next";\n\nconst config: NextConfig = { poweredByHeader: false, reactStrictMode: true };\n\nexport default config;\n',
    ".gitignore": "/node_modules/\n/.next/\n/.env*\n!/.env.example\n/next-env.d.ts\n/.pagaqr-setup.json*\n",
    ".env.example": [
      "DATABASE_URL",
      "PAGAQR_MIGRATOR_DATABASE_URL",
      "PAGAQR_APPLICATION_ROLE",
      "PAGAQR_ENVIRONMENT",
      "PAGAQR_STORE_ORIGIN",
      "PAGAQR_MERCHANT_NAME",
      "PAGAQR_DELIVERY_TERMS",
      "PAGAQR_PRIVACY_CONTROLLER",
      "PAGAQR_PRIVACY_ADDRESS",
      "PAGAQR_PRIVACY_CONTACT",
      "PAGAQR_PRIVACY_NOTICE_VERSION",
      "PAGAQR_PRIVACY_NOTICE_TEXT",
      "PEY_BASE_URL",
      "PEY_API_KEY",
      "PEY_API_KEY_ID",
      "PEY_BANK_ACCOUNT_ID",
      "PEY_APPROVED_CLABE",
      "PEY_WEBHOOK_SECRETS",
      "PEY_WEBHOOK_SECRET",
      "PAGAQR_PHONE_KEY_SECRET",
      "CRON_SECRET",
    ]
      .map((name) => name + "=\n")
      .join(""),
    ".node-version": profile.node + "\n",
    LICENSE: read("LICENSE", root),
    NOTICE: read("NOTICE", root),
    "README.md": read("next-postgres.md", scripts),
    "compatibility.json": json(profile),
  }),
);
