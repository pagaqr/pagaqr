import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const digest = (value: Uint8Array) => createHash("sha256").update(value).digest("hex");

export function registrySignatureEvidence(audit: Buffer, lock: Buffer, exitCode: number, revision?: string) {
  let result: unknown;
  try {
    result = JSON.parse(audit.toString("utf8")) as unknown;
  } catch {
    result = undefined;
  }
  const fields = result && typeof result === "object" ? (result as Record<string, unknown>) : {};
  const audited = typeof fields["audited"] === "number" ? fields["audited"] : null;
  const verified = typeof fields["verified"] === "number" ? fields["verified"] : null;
  const missing = Array.isArray(fields["missing"]) ? fields["missing"].length : null;
  const invalid = Array.isArray(fields["invalid"]) ? fields["invalid"].length : null;
  const accepted =
    exitCode === 0 &&
    audited !== null &&
    Number.isSafeInteger(audited) &&
    audited > 0 &&
    verified === audited &&
    missing === 0 &&
    invalid === 0;
  return {
    decision: accepted ? "accepted" : "blocked",
    sourceRevision: revision,
    lockfileSha256: digest(lock),
    auditSha256: digest(audit),
    audited,
    verified,
    missing,
    invalid,
  };
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  try {
    const [, , audit, output, code] = process.argv;
    if (!audit || !output || code === undefined) throw new Error("Missing signature evidence paths");
    const report = registrySignatureEvidence(
      readFileSync(audit),
      readFileSync("pnpm-lock.yaml"),
      Number(code),
      process.env["GITHUB_SHA"],
    );
    writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
    if (report.decision !== "accepted") process.exitCode = 1;
  } catch {
    console.error("Could not record registry signature evidence");
    process.exitCode = 1;
  }
}
