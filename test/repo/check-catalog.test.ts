import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");
const TOOL = join(ROOT, "tools", "check-catalog.mjs");

const DOC = [
  "# Versiones",
  "",
  "| Paquete | Versión |",
  "| --- | --- |",
  "| `vitest` | 5.1.2 |",
  "| `@types/node` | 26.6.11 |",
  "",
].join("\n");

function run(workspaceYaml: string) {
  const dir = mkdtempSync(join(tmpdir(), "check-catalog-"));
  writeFileSync(join(dir, "pnpm-workspace.yaml"), workspaceYaml);
  writeFileSync(join(dir, "versiones.md"), DOC);
  return spawnSync(process.execPath, [TOOL, join(dir, "pnpm-workspace.yaml"), join(dir, "versiones.md")], {
    encoding: "utf8",
  });
}

test("accepts a catalog that matches every version in the table", () => {
  const result = run('catalog:\n  vitest: 5.1.2\n  "@types/node": 26.6.11\n');
  expect(result.status).toBe(0);
});

test("rejects a catalog whose version differs from the table, naming the package", () => {
  const result = run('catalog:\n  vitest: 5.1.1\n  "@types/node": 26.6.11\n');
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("vitest");
});

test("rejects a catalog that is missing a package listed in the table", () => {
  const result = run("catalog:\n  vitest: 5.1.2\n");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("@types/node");
});

test("rejects a workspace file without catalog entries", () => {
  const result = run("packages:\n  - packages/*\n");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("catálogo vacío");
});

test("rejects a table without recognizable rows", () => {
  const dir = mkdtempSync(join(tmpdir(), "check-catalog-"));
  writeFileSync(join(dir, "pnpm-workspace.yaml"), "catalog:\n  vitest: 5.1.2\n");
  writeFileSync(join(dir, "versiones.md"), "# Versiones\n\nSin tabla.\n");
  const result = spawnSync(
    process.execPath,
    [TOOL, join(dir, "pnpm-workspace.yaml"), join(dir, "versiones.md")],
    {
      encoding: "utf8",
    },
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("tabla vacía");
});

test("rejects a table that lists the same package twice", () => {
  const dir = mkdtempSync(join(tmpdir(), "check-catalog-"));
  writeFileSync(join(dir, "pnpm-workspace.yaml"), "catalog:\n  vitest: 5.1.2\n");
  writeFileSync(join(dir, "versiones.md"), "| `vitest` | 5.1.2 |\n| `vitest` | 5.1.1 |\n");
  const result = spawnSync(
    process.execPath,
    [TOOL, join(dir, "pnpm-workspace.yaml"), join(dir, "versiones.md")],
    {
      encoding: "utf8",
    },
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("repetido");
});

test("the real catalog matches docs/development/versiones.md", () => {
  const result = spawnSync(process.execPath, [TOOL], { encoding: "utf8", cwd: ROOT });
  expect(result.stderr).toBe("");
  expect(result.status).toBe(0);
});
