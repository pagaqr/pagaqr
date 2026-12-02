import { spawnSync } from "node:child_process";
import { mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { expect, test } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");
const TSC = createRequire(import.meta.url).resolve("typescript/bin/tsc");

test.each(["pagaqr", "postgres"])("compiles the %s README example with TypeScript", (pkg) => {
  const readme = readFileSync(join(ROOT, "packages", pkg, "README.md"), "utf8");
  const snippets = [...readme.matchAll(/^```ts\r?\n([\s\S]+?)^```[ \t]*\r?$/gm)];
  expect(snippets.length, "The README needs a TypeScript example").toBeGreaterThan(0);
  const example = snippets.map(([, snippet]) => snippet).join("\n");
  expect(example).toMatch(/\bcreatePagaqr\s*\(/);

  using fixture = mkdtempDisposableSync(join(ROOT, "node_modules", ".pagaqr-readme-"));
  writeFileSync(join(fixture.path, "checkout.mts"), example);
  const project = join(fixture.path, "tsconfig.json");
  writeFileSync(
    project,
    JSON.stringify({
      extends: join(ROOT, "tsconfig.base.json"),
      compilerOptions: {
        types: ["node"],
        paths: {
          pagaqr: [join(ROOT, "packages/pagaqr/src/index.ts")],
          "pagaqr/app": [join(ROOT, "packages/pagaqr/src/entry/app.ts")],
          "pagaqr/fetch": [join(ROOT, "packages/pagaqr/src/adapters/fetch/index.ts")],
          "pagaqr/pey": [join(ROOT, "packages/pagaqr/src/adapters/pey/index.ts")],
          "@pagaqr/postgres": [join(ROOT, "packages/postgres/src/index.ts")],
        },
      },
      files: ["checkout.mts"],
    }),
  );

  const result = spawnSync(process.execPath, [TSC, "--project", project, "--pretty", "false"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  expect(result.status, result.stdout + result.stderr).toBe(0);
});
