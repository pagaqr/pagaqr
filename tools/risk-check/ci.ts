import { writeRiskReport } from "./report.js";

async function main(): Promise<void> {
  const destination = process.argv[2];
  if (!destination || process.argv.length !== 3) throw new Error("Pass the report output directory");
  process.exitCode = await writeRiskReport(process.cwd(), destination, process.env["GITHUB_SHA"]);
}

void main().catch((error: unknown) => {
  process.stderr.write((error instanceof Error ? error.message : "Risk check did not complete") + "\n");
  process.exitCode = 1;
});
