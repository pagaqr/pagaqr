import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { createFixture } from "../support/check-fixture.js";

interface RunEvidence {
  command: string[];
  assertion: string;
}

test("passes the selected worker override to the mutation subprocess", async () => {
  const { runCheck } = await import("../../src/cli/index.js");
  const fixture = createFixture(`import { expect, test } from "vitest";
import { approved } from "./subject.js";
test("accepts the approved value", () => {
  expect(process.env.TEST_PROFILE).toBe("ligero");
  expect(process.env.VITEST_MAX_WORKERS).toBe("1");
  expect(approved("allowed")).toBe(true);
});`);
  const context = {
    write: (line: string) => output.push(line),
    env: { ...process.env, TEST_PROFILE: "ligero", VITEST_MAX_WORKERS: "1" },
  };
  const output: string[] = [];
  const args = ["--root", fixture.root, "--json"];
  expect(await runCheck(["verify", ...args], context)).toBe(0);
  expect(JSON.parse(output.join(""))).toMatchObject({ controls: [{ status: "passed", executedTests: 1 }] });
  output.length = 0;
  expect(await runCheck(["mutate", ...args], context)).toBe(0);
  const { controls } = JSON.parse(output.join("")) as { controls: { evidenceFile: string }[] };
  const control = controls[0];
  expect(control).toMatchObject({ status: "detected", executedTests: 1 });
  if (!control) throw new Error("Expected a mutation result with evidence");
  const evidence = JSON.parse(readFileSync(control.evidenceFile, "utf8")) as {
    control: RunEvidence;
    mutated: RunEvidence;
    edits: { path: string; before: string; after: string }[];
    hashes: { path: string; before: string; restored: string }[];
  };
  expect(evidence).toMatchObject({
    controlCount: 1,
    manifestSha256: fixture.getHash("pagaqr.check.json"),
    control: { executedTests: 1, status: "passed" },
    mutated: { executedTests: 1, status: "assertion" },
  });
  expect(evidence.edits.map(({ path }) => path)).toEqual(["tests/subject.ts", "tests/secondary.ts"]);
  expect(evidence.edits[0]).toMatchObject({
    before: 'return value === "allowed"',
    after: 'return value !== "allowed"',
  });
  for (const path of ["tests/subject.ts", "tests/secondary.ts"]) {
    expect(evidence.hashes).toContainEqual({
      path,
      before: fixture.getHash(path),
      restored: fixture.getHash(path),
    });
  }
  expect(evidence.mutated.assertion).toContain("expected false to be true");
  for (const { command } of [evidence.control, evidence.mutated]) {
    expect(command.slice(-2)).toEqual(["-t", "^accepts the approved value$"]);
    expect(command.some((arg) => arg === "--maxWorkers" || arg.startsWith("--maxWorkers="))).toBe(false);
  }
});
