import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createFixture } from "../support/check-fixture.js";

test("restores CRLF and BOM byte for byte", async () => {
  const { loadManifest } = await import("../../src/manifest/index.js");
  const { mutateControl } = await import("../../src/mutants/index.js");
  const fixture = createFixture();
  const manifest = loadManifest(fixture.root);
  const bytes = readFileSync(join(fixture.root, "tests/subject.ts"));
  const secondary = readFileSync(join(fixture.root, "tests/secondary.ts"));
  let runs = 0;
  const outcome = mutateControl(manifest, fixture.control, () =>
    Promise.resolve(
      ++runs === 1
        ? { code: 0, status: "passed", assertion: "" }
        : { code: 1, status: "assertion", assertion: "AssertionError: fixture failed" },
    ),
  );
  await expect(outcome).resolves.toMatchObject({ restored: true });
  const result = await outcome;
  expect(result.status).toBe("detected");
  expect(result.restored).toBe(true);
  expect(readFileSync(join(result.copy, "tests/subject.ts"))).toEqual(bytes);
  expect(readFileSync(join(result.copy, "tests/secondary.ts"))).toEqual(secondary);
});
