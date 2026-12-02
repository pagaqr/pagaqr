import { expect, test } from "vitest";
import { createFixture } from "../support/check-fixture.js";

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
    write: () => undefined,
    env: { ...process.env, TEST_PROFILE: "ligero", VITEST_MAX_WORKERS: "1" },
  };
  expect(await runCheck(["verify", "--root", fixture.root], context)).toBe(0);
  expect(await runCheck(["mutate", "--root", fixture.root], context)).toBe(0);
});
