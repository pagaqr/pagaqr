import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "vitest";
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
  copyFileSync(join(PACKAGE, "scripts/next-postgres.md"), join(template, "scripts/next-postgres.md"));
  copyFileSync(join(PACKAGE, "dist/catalogue.js"), join(template, "dist/catalogue.js"));

  execFileSync("git", ["init", "--quiet"], { cwd: root });
  execFileSync("git", ["add", "--", config, trackedTest], { cwd: demo });
  execFileSync(process.execPath, [builder], { cwd: root });
  const assets = JSON.parse(readFileSync(join(template, "dist/next-postgres.json"), "utf8")) as Record<
    string,
    string
  >;
  expect(Object.keys(assets).filter((name) => name.startsWith("src/"))).toEqual([config]);
});
