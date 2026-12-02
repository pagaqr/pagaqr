import { expect, test } from "vitest";
import { createFixture } from "../support/check-fixture.js";

test("returns a failing exit code for a surviving mutation", async () => {
  const { runCheck } = await import("../../src/cli/index.js");
  const fixture = createFixture(
    undefined,
    'return value === "allowed"',
    'return Boolean(value === "allowed")',
  );
  const output: string[] = [];
  expect(
    await runCheck(["mutate", "--root", fixture.root, "--json"], { write: (line) => output.push(line) }),
  ).toBe(1);
  expect(JSON.parse(output.join(""))).toMatchObject({ ok: false, controls: [{ status: "survived" }] });
});

test("reports the verified risk and its mapping", async () => {
  const { runCheck } = await import("../../src/cli/index.js");
  const fixture = createFixture();
  const output: string[] = [];
  expect(await runCheck(["verify", "--root", fixture.root], { write: (line) => output.push(line) })).toBe(0);
  expect(output.join(" ")).toContain("approve-only-allowed-value");
  expect(output.join(" ")).toContain("mapeado a CWE-20");
  expect(await runCheck(["verify", "--unknown"], { write: () => undefined })).toBe(2);
});
