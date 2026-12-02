import { expect, test } from "vitest";
import { createFixture } from "../support/check-fixture.js";

test("the CLI attributes a real integration failure and restores the fixture", async () => {
  const { runCheck } = await import("../../src/cli/index.js");
  const fixture = createFixture();
  const before = fixture.getHash("tests/subject.ts");
  const written: string[] = [];
  const code = await runCheck(["mutate", "--root", fixture.root, "--json"], {
    write: (line: string) => written.push(line),
  });
  expect(code).toBe(0);
  expect(JSON.parse(written.join(""))).toMatchObject({
    ok: true,
    controls: [{ id: fixture.control.id, references: ["CWE-20"], status: "detected" }],
  });
  expect(fixture.getHash("tests/subject.ts")).toBe(before);
});
