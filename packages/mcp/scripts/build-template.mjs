import { execFileSync } from "node:child_process";
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { catalogue } from "../dist/catalogue.js";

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
    build: "next build",
    start: "next start",
    "db:prepare": "node --conditions=react-server dev/prepare-database.mjs",
  },
  dependencies: { ...profile.dependencies, ...profile.workspace },
  devDependencies: profile.devDependencies,
};

mkdirSync(new URL("../dist/", import.meta.url), { recursive: true });
writeFileSync(
  output,
  json({
    ...assets,
    "package.json": json(manifest),
    "tsconfig.json": json({
      ...base,
      compilerOptions: { ...base.compilerOptions, ...next.compilerOptions },
      include: next.include,
      exclude: next.exclude,
    }),
    "next.config.ts":
      'import type { NextConfig } from "next";\n\nconst config: NextConfig = { poweredByHeader: false, reactStrictMode: true };\n\nexport default config;\n',
    ".gitignore": "/node_modules/\n/.next/\n/.env*\n!/.env.example\n/next-env.d.ts\n",
    ".env.example": [
      "DATABASE_URL",
      "PAGAQR_MIGRATOR_DATABASE_URL",
      "PAGAQR_APPLICATION_ROLE",
      "PAGAQR_ENVIRONMENT",
      "PAGAQR_STORE_ORIGIN",
      "PAGAQR_MERCHANT_NAME",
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
