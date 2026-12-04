import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid SARIF object");
  return value as Record<string, unknown>;
}

function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("Invalid SARIF list");
  return value;
}

export function highSecurityFindings(input: unknown): string[] {
  const document = record(input);
  const runs = array(document["runs"]);
  if (document["version"] !== "2.1.0" || runs.length === 0) throw new Error("Missing SARIF analysis");
  return runs.flatMap((value) => {
    const run = record(value);
    const tool = record(run["tool"]);
    const driver = record(tool["driver"]);
    if (driver["name"] !== "CodeQL") throw new Error("Unexpected SARIF analyzer");
    const rules = new Map<string, number>();
    for (const component of [driver, ...array(tool["extensions"] ?? []).map(record)]) {
      for (const entry of array(component["rules"] ?? [])) {
        const rule = record(entry);
        const id = rule["id"];
        if (typeof id !== "string" || id === "") throw new Error("Missing SARIF rule id");
        const properties = record(rule["properties"] ?? {});
        const raw = properties["security-severity"];
        if (raw !== undefined && typeof raw !== "number" && (typeof raw !== "string" || raw.trim() === "")) {
          throw new Error("Invalid security severity");
        }
        const severity = raw === undefined ? 0 : Number(raw);
        if (!Number.isFinite(severity) || severity < 0 || severity > 10)
          throw new Error("Invalid security severity");
        if (raw === undefined && array(properties["tags"] ?? []).includes("security")) {
          throw new Error("Security rule has no severity");
        }
        rules.set(id, Math.max(rules.get(id) ?? 0, severity));
      }
    }
    return array(run["results"]).flatMap((entry) => {
      const result = record(entry);
      const id = result["ruleId"];
      if (typeof id !== "string" || !rules.has(id)) throw new Error("Undeclared SARIF result");
      return (rules.get(id) ?? 0) >= 7 ? [id] : [];
    });
  });
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const directory = process.argv[2];
  if (!directory) throw new Error("Missing SARIF results directory");
  const reports = readdirSync(directory).filter((name) => name.endsWith(".sarif"));
  if (reports.length === 0) throw new Error("Missing SARIF reports");
  const findings = reports.flatMap((name) =>
    highSecurityFindings(JSON.parse(readFileSync(join(directory, name), "utf8"))),
  );
  if (findings.length > 0)
    throw new Error("High or critical CodeQL findings: " + [...new Set(findings)].join(", "));
  console.info("CodeQL reports contain no high or critical security findings");
}
