#!/usr/bin/env node
// Comprueba que el catálogo de pnpm-workspace.yaml y la tabla de
// docs/development/versiones.md digan lo mismo, en las dos direcciones:
// cada paquete de la tabla está en el catálogo con la misma versión, y cada
// entrada del catálogo aparece en la tabla.
//
// Uso: node tools/check-catalog.mjs [pnpm-workspace.yaml] [versiones.md]
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const root = process.cwd();
const workspacePath = process.argv[2] ?? join(root, "pnpm-workspace.yaml");
const docPath = process.argv[3] ?? join(root, "docs", "development", "versiones.md");

const catalog = parse(readFileSync(workspacePath, "utf8"))?.catalog ?? {};

const problems = [];

const table = new Map();
for (const line of readFileSync(docPath, "utf8").split(/\r?\n/)) {
  const match = /^\|\s*`([^`]+)`\s*\|\s*([0-9][^\s|]*)\s*\|/.exec(line);
  if (!match) continue;
  if (table.has(match[1])) problems.push(`${match[1]}: paquete repetido en la tabla`);
  table.set(match[1], match[2]);
}

// Una comparación vacía no demuestra nada: los dos lados deben tener entradas.
if (Object.keys(catalog).length === 0) problems.push(`catálogo vacío en ${workspacePath}`);
if (table.size === 0) problems.push(`tabla vacía en ${docPath}`);

for (const [name, version] of table) {
  if (!(name in catalog)) problems.push(`${name}: está en la tabla y falta en el catálogo`);
  else if (String(catalog[name]) !== version)
    problems.push(`${name}: el catálogo dice ${catalog[name]} y la tabla ${version}`);
}
for (const name of Object.keys(catalog)) {
  if (!table.has(name)) problems.push(`${name}: está en el catálogo y falta en la tabla`);
}

if (problems.length > 0) {
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  process.exit(1);
}
process.stdout.write(`catálogo y tabla coinciden: ${table.size} paquetes comparados\n`);
