import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const roles = ["administration", "directors", "compliance", "customer-facing"] as const;
const topics = ["law", "secondary-rules", "internal-manual"] as const;
type Role = (typeof roles)[number];
type Topic = (typeof topics)[number];

interface Participant {
  readonly reference: string;
  readonly roles: readonly Role[];
  readonly selection: { readonly reviewedOn: string; readonly decisionRef: string } | null;
  readonly training: {
    readonly completedOn: string;
    readonly evidenceRef: string;
    readonly manualVersion: string;
    readonly topics: readonly Topic[];
  } | null;
}

export interface TrainingProgram {
  readonly year: number;
  readonly planRef: string;
  readonly manualVersion: string;
  readonly applicableRoles: readonly Role[];
  readonly participants: readonly Participant[];
}

const opaque = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const version = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function yearOf(date: string): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const parsed = new Date(date + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
    ? parsed.getUTCFullYear()
    : undefined;
}

/** Checks references to evidence; the underlying records remain in the store's custody. */
export function reviewTrainingProgram(program: TrainingProgram) {
  const findings = new Set<string>();
  const { year, planRef, manualVersion, applicableRoles, participants } = program;
  if (
    !Number.isInteger(year) ||
    year < 1 ||
    year > 9999 ||
    !opaque.test(planRef) ||
    !version.test(manualVersion)
  ) {
    findings.add("invalid_program");
  }
  if (!applicableRoles.length || applicableRoles.some((role) => !roles.includes(role))) {
    findings.add("invalid_roles");
  }
  const roster = new Set<string>();
  const covered = new Set(participants.flatMap((member) => member.roles));
  if (applicableRoles.some((role) => !covered.has(role))) findings.add("role_not_covered");
  for (const member of participants) {
    if (
      !opaque.test(member.reference) ||
      roster.has(member.reference) ||
      !member.roles.length ||
      member.roles.some((role) => !applicableRoles.includes(role))
    ) {
      findings.add("invalid_participant");
    }
    roster.add(member.reference);
    if (
      !member.selection ||
      yearOf(member.selection.reviewedOn) === undefined ||
      !opaque.test(member.selection.decisionRef)
    ) {
      findings.add("selection_missing");
    }
    const training = member.training;
    if (!training || !opaque.test(training.evidenceRef)) {
      findings.add("training_missing");
      continue;
    }
    if (yearOf(training.completedOn) !== year) findings.add("training_out_of_period");
    if (training.manualVersion !== manualVersion) findings.add("manual_version_mismatch");
    if (!topics.every((topic) => training.topics.includes(topic))) findings.add("topics_missing");
  }
  return { year, participants: participants.length, findings: [...findings] };
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  try {
    const input = process.argv[2];
    if (!input) throw new Error("Missing program");
    const report = reviewTrainingProgram(JSON.parse(readFileSync(input, "utf8")) as TrainingProgram);
    console.log(JSON.stringify(report));
    process.exitCode = report.findings.length ? 1 : 0;
  } catch {
    console.error("Could not review the training program");
    process.exitCode = 2;
  }
}
