import { execFileSync } from "node:child_process";
import { mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCheck } from "../../packages/check/src/cli/index.js";

interface ReportControl {
  id: string;
  status: string;
  baseline: string;
  executedTests: number;
  restored: boolean;
  test: { path: string; name: string };
  evidenceFile?: string;
  externalReason?: string;
}

interface CheckReport {
  ok: boolean;
  sourceRevision?: string;
  manifestSha256?: string;
  controls?: ReportControl[];
  notCovered?: { id: string; reason: string }[];
  error?: string;
}

export function summarizeRiskReport(report: CheckReport) {
  const controls = report.controls ?? [];
  const risk = ({ id }: ReportControl) => id.replace(/^(pq-\d{2})-.*$/, "$1");
  return {
    coveredRisks: new Set(controls.map(risk)).size,
    partiallyCoveredRisks: new Set(controls.filter(({ externalReason }) => externalReason).map(risk)).size,
    controls: controls.length,
    detectedMutants: controls.filter((item) => item.status === "detected" && item.restored).length,
    uncoveredRisks: report.notCovered?.length ?? 0,
  };
}

export function renderRiskReport(report: CheckReport, revision: string): string {
  const { coveredRisks, partiallyCoveredRisks, controls, detectedMutants, uncoveredRisks } =
    summarizeRiskReport(report);
  const lines = [
    `${coveredRisks} riesgos cubiertos · ${controls} controles · ${detectedMutants} mutantes detectados · ${uncoveredRisks} riesgos fuera de cobertura`,
    `SHA ${revision}`,
    `Cómo auditar · https://github.com/pagaqr/pagaqr/blob/${revision}/docs/compliance/como-auditar.md`,
    `Manifiesto SHA-256 ${report.manifestSha256 ?? "sin verificar"}`,
    `Resultado ${report.ok ? "verde" : "rojo"}`,
  ];
  if (partiallyCoveredRisks > 0)
    lines.push(`Riesgos cubiertos con una parte externa: ${partiallyCoveredRisks}`);
  if (report.error) lines.push(report.error);
  for (const control of report.controls ?? []) {
    lines.push(
      `${control.id}: ${control.status} · contrapeso ${control.baseline} · restaurado ${control.restored} · ${control.test.path} > ${control.test.name}`,
    );
    if (control.externalReason) lines.push(`  Parte externa · ${control.externalReason}`);
  }
  for (const { id, reason } of report.notCovered ?? []) lines.push(`${id}: fuera de cobertura · ${reason}`);
  return lines.join("\n") + "\n";
}

export function requireCheckoutRevision(expected: string | undefined, head: string, status = ""): string {
  if (expected === undefined || !/^[a-f0-9]{40}$/.test(expected) || expected !== head) {
    throw new Error("Risk check checkout does not match GITHUB_SHA");
  }
  if (status.length > 0) throw new Error("Risk check checkout is not clean");
  return head;
}

function checkoutRevision(root: string, expected: string | undefined): string {
  const options = { cwd: root, encoding: "utf8", windowsHide: true } as const;
  const head = execFileSync("git", ["rev-parse", "HEAD"], options).trim();
  const status = execFileSync("git", ["status", "--porcelain", "--untracked-files=normal"], options);
  return requireCheckoutRevision(expected, head, status);
}

export async function writeRiskReport(
  root: string,
  output: string,
  expected: string | undefined,
): Promise<number> {
  const revision = checkoutRevision(root, expected);
  using scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-risk-check-"));
  let json = "";
  const code = await runCheck(["mutate", "--root", root, "--json"], {
    env: { ...process.env, GITHUB_SHA: revision },
    mutationDirectory: scratch.path,
    write: (line) => {
      json = line;
    },
  });
  checkoutRevision(root, revision);
  const report = JSON.parse(json) as CheckReport;
  if (report.ok && report.sourceRevision !== revision) throw new Error("Unexpected Check report revision");
  for (const control of report.controls ?? []) delete control.evidenceFile;
  const verified = { ...report, ok: report.ok && code === 0, sourceRevision: revision };
  writeFileSync(
    join(output, "pagaqr-risk-check.json"),
    JSON.stringify({ ...verified, summary: summarizeRiskReport(verified) }, null, 2) + "\n",
  );
  writeFileSync(join(output, "pagaqr-risk-check.txt"), renderRiskReport(verified, revision));
  return code;
}
