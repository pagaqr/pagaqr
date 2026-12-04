import { expect, test } from "vitest";
import { createFixture } from "../support/check-fixture.js";

test("does not mutate after a red or empty control run", async () => {
  const { loadManifest } = await import("../../src/manifest/index.js");
  const { mutateControl } = await import("../../src/mutants/index.js");
  for (const status of ["assertion", "missing"] as const) {
    const fixture = createFixture();
    const manifest = loadManifest(fixture.root);
    let runs = 0;
    const result = await mutateControl(manifest, fixture.control, () => {
      runs++;
      return Promise.resolve({ code: 1, status, assertion: "", executedTests: status === "missing" ? 0 : 1 });
    });
    expect(result.status).toBe("control-failed");
    expect(runs).toBe(1);
    expect(result.mutated).toBeUndefined();
  }
});

test("does not credit an assertion when an unrelated case also failed", async () => {
  const { classifyReport } = await import("../../src/manifest/runner.js");
  const path = "tests/subject.test.ts";
  const report = {
    testResults: [
      {
        name: path,
        assertionResults: [
          { fullName: "expected", status: "failed", failureMessages: ["AssertionError: expected mismatch"] },
          { fullName: "different", status: "failed", failureMessages: ["Error: fixture unavailable"] },
        ],
      },
    ],
  };
  expect(classifyReport(report, path, "expected", 1).status).toBe("unrelated");
});

test("does not credit failures without an assertion", async () => {
  const { classifyReport } = await import("../../src/manifest/runner.js");
  const path = "tests/subject.test.ts";
  const report = {
    testResults: [
      {
        name: path,
        assertionResults: [
          { fullName: "expected", status: "failed", failureMessages: ["Error: service unavailable"] },
        ],
      },
    ],
  };
  expect(classifyReport(report, path, "expected", 1).status).toBe("unrelated");
});

test("attributes Vitest promise assertions without crediting ordinary errors", async () => {
  const { classifyReport } = await import("../../src/manifest/runner.js");
  const path = "tests/subject.test.ts";
  const line = "Error: expected a promise result to equal the approved result";
  const runnerFrame =
    "    at Assertion.__VITEST_RESOLVES__ (file:///node_modules/vitest/dist/chunks/index.js:1:2)";
  const classify = (message: string) =>
    classifyReport(
      {
        testResults: [
          {
            name: path,
            assertionResults: [{ fullName: "expected", status: "failed", failureMessages: [message] }],
          },
        ],
      },
      path,
      "expected",
      1,
    );
  expect(classify(line + "\n" + runnerFrame)).toMatchObject({ status: "assertion", assertion: line });
  expect(classify(line + "\n    at fixture (file:///tests/subject.test.ts:3:5)").status).toBe("unrelated");
});

test("does not credit a timed-out or unmatched mutation", async () => {
  const { loadManifest } = await import("../../src/manifest/index.js");
  const { mutateControl } = await import("../../src/mutants/index.js");
  for (const status of ["timeout", "missing"] as const) {
    const fixture = createFixture();
    let calls = 0;
    const result = await mutateControl(loadManifest(fixture.root), fixture.control, () =>
      Promise.resolve(
        ++calls === 1
          ? { code: 0, status: "passed", assertion: "", executedTests: 1 }
          : { code: 1, status, assertion: "", executedTests: 0 },
      ),
    );
    expect(result).toMatchObject({ status, restored: true, mutated: { status, executedTests: 0 } });
  }
});

test("counts executed tests but excludes skipped cases", async () => {
  const { classifyReport } = await import("../../src/manifest/runner.js");
  const path = "tests/subject.test.ts";
  const report = {
    testResults: [
      {
        name: path,
        assertionResults: [
          { fullName: "expected", status: "passed" },
          { fullName: "not selected", status: "pending" },
        ],
      },
    ],
  };
  expect(classifyReport(report, path, "expected", 0)).toMatchObject({ status: "passed", executedTests: 1 });
  expect(classifyReport(report, path, "not selected", 0).status).toBe("missing");
});

test("rejects an unrelated failure as mutation evidence", async () => {
  const { loadManifest } = await import("../../src/manifest/index.js");
  const { mutateControl } = await import("../../src/mutants/index.js");
  const fixture = createFixture();
  const manifest = loadManifest(fixture.root);
  let runs = 0;
  const result = await mutateControl(manifest, fixture.control, () =>
    Promise.resolve(
      ++runs === 1
        ? { code: 0, status: "passed", assertion: "", executedTests: 1 }
        : { code: 1, status: "unrelated", assertion: "", executedTests: 1 },
    ),
  );
  expect(result.status).toBe("unrelated");
  expect(result.restored).toBe(true);
});
