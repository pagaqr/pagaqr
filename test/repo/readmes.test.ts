import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");

const FOLDERS = [
  "packages/pagaqr",
  "packages/postgres",
  "packages/mysql",
  "packages/mongodb",
  "packages/dynamodb",
  "packages/express",
  "packages/checkout-react",
  "packages/check",
  "packages/mcp",
  "apps/demo",
  "tools/arch-mutants",
  "tools/tarball-smoke",
  "tools/pey-capture",
  "test",
];

test("versioned READMEs and package entry comments carry no ephemeral plan references", () => {
  const offenders: string[] = [];
  for (const folder of FOLDERS) {
    for (const file of [join(folder, "README.md"), join(folder, "src", "index.ts")]) {
      const path = join(ROOT, file);
      if (!existsSync(path)) continue;
      const text = readFileSync(path, "utf8");
      if (/\bfase \d|\blane [AB]\b|\bPending:/i.test(text)) offenders.push(file);
    }
  }
  expect(offenders).toEqual([]);
});

// The list comes from git, so a file added anywhere is checked. Work documents live in an ignored
// folder and never reach the repository: nothing versioned may link to it or carry its identifiers.
// Breaks with: a versioned document with a Markdown link into that folder, e.g. one added to docs/README.md.
test("no versioned file links to temp/ or carries work-document ids", () => {
  const files = execSync("git ls-files -co --exclude-standard -z", { cwd: ROOT, encoding: "utf8" })
    .split("\0")
    .filter((file) => file !== "" && /\.(md|ts|mts|cts|js|mjs|cjs|json|jsonc|ya?ml|txt)$/.test(file))
    .filter((file) => existsSync(join(ROOT, file)));
  expect(files.length).toBeGreaterThan(50);
  const pattern = /\]\((?:\.{1,2}\/)*temp\/|\bAC-\d+\b|\bD-\d{2}\b|\bPQ-\d+\b/;
  const offenders = files.filter((file) => pattern.test(readFileSync(join(ROOT, file), "utf8")));
  expect(offenders).toEqual([]);
});

test("every package, app, tool and the test folder documents its purpose in a README", () => {
  const missing = FOLDERS.filter((folder) => !existsSync(join(ROOT, folder, "README.md")));
  expect(missing).toEqual([]);
});
