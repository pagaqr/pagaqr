import { expect, test } from "vitest";
import { reviewTrainingProgram, type TrainingProgram } from "../../tools/pld-training.js";

const uuid = (suffix: string) => "00000000-0000-4000-8000-" + suffix.padStart(12, "0");
const program: TrainingProgram = {
  year: 2026,
  planRef: uuid("1"),
  manualVersion: "manual-2026.2",
  applicableRoles: ["administration", "compliance", "customer-facing"],
  participants: [
    {
      reference: uuid("2"),
      roles: ["administration", "compliance", "customer-facing"],
      selection: { reviewedOn: "2025-12-18", decisionRef: uuid("3") },
      training: {
        completedOn: "2026-02-27",
        evidenceRef: uuid("4"),
        manualVersion: "manual-2026.2",
        topics: ["law", "secondary-rules", "internal-manual"],
      },
    },
  ],
};

test("checks each applicable role against documented selection and current annual training", () => {
  const review = reviewTrainingProgram(program);
  expect(review).toEqual({ year: 2026, participants: 1, findings: [] });
  expect(JSON.stringify(review)).not.toContain(uuid("2"));
});

test("flags an uncovered role and training from the wrong year or manual version", () => {
  const [member] = program.participants;
  if (!member?.training) throw new Error("Incomplete fixture");
  expect(
    reviewTrainingProgram({
      ...program,
      participants: [
        {
          ...member,
          roles: ["administration", "customer-facing"],
          training: { ...member.training, completedOn: "2025-12-30", manualVersion: "old", topics: ["law"] },
        },
      ],
    }).findings,
  ).toEqual(["role_not_covered", "training_out_of_period", "manual_version_mismatch", "topics_missing"]);
});

test("requires a substantiated selection and an approved annual plan", () => {
  const [member] = program.participants;
  if (!member) throw new Error("Incomplete fixture");
  expect(
    reviewTrainingProgram({
      ...program,
      planRef: "unapproved",
      participants: [{ ...member, selection: null }],
    }).findings,
  ).toEqual(["invalid_program", "selection_missing"]);
});
