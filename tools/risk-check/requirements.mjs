import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const directory = process.argv[2];
const catalog = process.argv[3] === "--catalog";
if (!directory || (process.argv.length !== 3 && !(catalog && process.argv.length === 4))) {
  throw new Error("Pass the audit records directory and optionally --catalog");
}

const requirements = [];
for (const file of readdirSync(directory)
  .filter((name) => name.endsWith(".json"))
  .sort()) {
  const registry = JSON.parse(readFileSync(join(directory, file), "utf8"));
  if (!Array.isArray(registry.rows)) continue;
  for (const row of registry.rows) {
    const risks = row.risks ?? [];
    if (typeof row.id !== "string" || !Array.isArray(risks)) {
      throw new Error(`Malformed risk references in ${file}`);
    }
    if (risks.some((risk) => typeof risk !== "string" || !/^PQ-(?:0[1-9]|[1-4]\d|5[0-5])$/.test(risk))) {
      throw new Error(`Unknown risk referenced by ${file}: ${row.id}`);
    }
    if (!catalog && risks.length === 0) continue;
    requirements.push({
      framework: file.slice(0, -5),
      id: row.id,
      ...(catalog ? { result: row.applicability === "no-aplica" ? "no-aplica" : row.result } : {}),
      risks: [...new Set(risks.map((risk) => risk.toLowerCase()))].sort(),
    });
  }
}
if (requirements.length === 0) throw new Error("No risk references found in the audit records");
process.stdout.write(JSON.stringify({ version: 1, requirements }, null, 2) + "\n");
