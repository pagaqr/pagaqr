import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";
import { runCheck } from "../../check/src/cli/index.js";
import { loadManifest } from "../../check/src/manifest/index.js";
import { build, PACKAGE, writeJson } from "./support.js";

test("assembles tracked storefront sources without bundling local files or tests", () => {
  build();
  using scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-assets-fixture-"));
  const root = scratch.path;
  const demo = join(root, "apps/demo");
  const config = "src/pagaqr/config.ts";
  const trackedTest = "src/pagaqr/config.test.ts";
  const untracked = "src/pagaqr/local-input.ts";
  mkdirSync(join(demo, "public/products"), { recursive: true });
  mkdirSync(join(demo, dirname(config)), { recursive: true });
  for (const name of [config, trackedTest, untracked]) {
    writeFileSync(join(demo, name), '  const webhookSecrets = read("PEY_WEBHOOK_SECRETS", (v) => {\n');
  }
  writeJson(join(root, "tsconfig.base.json"), { compilerOptions: {} });
  writeJson(join(demo, "tsconfig.next.json"), { compilerOptions: {} });
  for (const name of ["LICENSE", "NOTICE"]) writeFileSync(join(root, name), "Fixture");
  const template = join(root, "packages/mcp");
  const builder = join(template, "scripts/build-template.mjs");
  mkdirSync(dirname(builder), { recursive: true });
  mkdirSync(join(template, "dist"));
  writeJson(join(template, "package.json"), { type: "module" });
  copyFileSync(join(PACKAGE, "scripts/build-template.mjs"), builder);
  for (const script of ["next-postgres.md", "next-postgres-privacy-notice.ts.txt"]) {
    copyFileSync(join(PACKAGE, "scripts", script), join(template, "scripts", script));
  }
  copyFileSync(join(PACKAGE, "dist/catalogue.js"), join(template, "dist/catalogue.js"));
  mkdirSync(join(template, "dist/setup"));
  copyFileSync(join(PACKAGE, "dist/setup/notice.js"), join(template, "dist/setup/notice.js"));
  cpSync(join(PACKAGE, "../postgres/migrations"), join(root, "packages/postgres/migrations"), {
    recursive: true,
  });

  execFileSync("git", ["init", "--quiet"], { cwd: root });
  execFileSync("git", ["add", "--", config, trackedTest], { cwd: demo });
  execFileSync(process.execPath, [builder], { cwd: root });
  const assets = JSON.parse(readFileSync(join(template, "dist/next-postgres.json"), "utf8")) as Record<
    string,
    string
  >;
  expect(Object.keys(assets).filter((name) => name.startsWith("src/"))).toEqual([
    config,
    "src/pagaqr/privacy-notice.ts",
  ]);
});

test("requires the merchant to configure and version the generated privacy notice", () => {
  build();
  const assets = JSON.parse(readFileSync(join(PACKAGE, "dist/next-postgres.json"), "utf8")) as Record<
    string,
    string
  >;
  expect(assets[".env.example"]).toContain("PAGAQR_PRIVACY_NOTICE_VERSION=");
  expect(assets[".env.example"]).toContain("PAGAQR_PRIVACY_CONTROLLER=");
  expect(assets["src/pagaqr/privacy-notice.ts"]).toContain("PAGAQR_PRIVACY_NOTICE_VERSION");
  expect(assets["src/pagaqr/privacy-notice.ts"]).not.toContain("pagarqr@gmail.com");
  // Nothing a merchant publishes may send its buyers to the PagaQR project.
  const ours = Object.keys(assets).filter((name) => assets[name]?.includes("pagarqr@gmail.com"));
  expect(ours).toEqual([]);
  expect(assets[".env.example"]).toContain("PAGAQR_DELIVERY_TERMS=");
});

test("packages the human-only bin and runs Check before Next in the generated store", () => {
  build();
  const assets = JSON.parse(readFileSync(join(PACKAGE, "dist/next-postgres.json"), "utf8")) as Record<
    string,
    string
  >;
  const manifest = JSON.parse(assets["package.json"] ?? "") as {
    scripts: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  expect(manifest.scripts["build"]).toBe("pagaqr-check verify --root . && next build");
  expect(manifest.devDependencies["@pagaqr/check"]).toBeDefined();
  using generated = mkdtempDisposableSync(join(tmpdir(), "pagaqr-template-check-"));
  for (const path of [
    "pagaqr.check.json",
    "pagaqr.inventory.json",
    "checks/payment-security.test.mjs",
    "checks/payment-change.json",
  ]) {
    const content = assets[path];
    expect(content, path).toBeDefined();
    mkdirSync(dirname(join(generated.path, path)), { recursive: true });
    writeFileSync(join(generated.path, path), content ?? "");
  }
  expect(loadManifest(generated.path).controls.map(({ id }) => id)).toEqual(["reviewed-payment-routes"]);
  expect(loadManifest(join(PACKAGE, "../..")).controls.map(({ id }) => id)).toContain("pq-26-terminal");
  expect(assets["AGENTS.md"]).toContain("Pídele a la persona");
  expect(assets["AGENTS.md"]).toContain("npx -y -p @pagaqr/mcp pagaqr-setup");
  expect(assets["README.md"]).toContain("npx -y -p @pagaqr/mcp pagaqr-setup");
  const child = spawnSync(process.execPath, [join(PACKAGE, "dist/setup-cli.js")], {
    input: "",
    encoding: "utf8",
    windowsHide: true,
  });
  expect(child.status).toBe(2);
  expect(child.stdout).toContain("terminal local interactiva");
});

test("the generated store Check rejects changes to the reviewed routes and installed migrations", async () => {
  build();
  const assets = JSON.parse(readFileSync(join(PACKAGE, "dist/next-postgres.json"), "utf8")) as Record<
    string,
    string
  >;
  using generated = mkdtempDisposableSync(join(tmpdir(), "pagaqr-store-control-"));
  for (const [path, content] of Object.entries(assets)) {
    const target = join(generated.path, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  const modules = join(generated.path, "node_modules");
  mkdirSync(modules);
  symlinkSync(join(PACKAGE, "../../node_modules/vitest"), join(modules, "vitest"), "junction");
  const postgres = join(modules, "@pagaqr/postgres");
  mkdirSync(join(postgres, "dist"), { recursive: true });
  writeJson(join(postgres, "package.json"), { type: "module", exports: "./dist/migrate.js" });
  for (const name of ["migrate", "client", "migrations"]) {
    const original = readFileSync(join(PACKAGE, "../postgres/src", name + ".ts"), "utf8");
    const { outputText } = ts.transpileModule(original, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
    });
    writeFileSync(join(postgres, "dist", name + ".js"), outputText);
  }
  const args = ["verify", "--root", generated.path, "--json"];
  const reports: string[] = [];
  const output = { write: (line: string) => reports.push(line) };
  expect(await runCheck(args, output)).toBe(0);

  const route = join(generated.path, "src/proxy.ts");
  const source = readFileSync(route);
  writeFileSync(route, source.toString("utf8") + "\n// local storefront edit\n");
  expect(await runCheck(args, output)).toBe(1);
  expect(JSON.parse(reports.at(-1) ?? "")).toMatchObject({
    ok: false,
    controls: [{ id: "reviewed-payment-routes", status: "assertion", executedTests: 1 }],
  });
  writeFileSync(route, source);

  const initialMigration = join(postgres, "dist/migrations.js");
  const schema = readFileSync(initialMigration, "utf8");
  const confirmation = /CREATE TABLE pagaqr_confirmations \(\\n {2}order_id +text +PRIMARY KEY,/;
  expect(schema).toMatch(confirmation);
  writeFileSync(
    initialMigration,
    schema.replace(confirmation, (definition) => definition.replace("PRIMARY KEY", "NOT NULL")),
  );
  expect(await runCheck(args, output)).toBe(1);
  expect(JSON.parse(reports.at(-1) ?? "")).toMatchObject({
    ok: false,
    controls: [{ id: "reviewed-payment-routes", status: "assertion", executedTests: 1 }],
  });
}, 30_000);
