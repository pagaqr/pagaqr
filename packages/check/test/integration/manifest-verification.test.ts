import { expect, test } from "vitest";
import { createFixture } from "../support/check-fixture.js";

test("rejects an expected control without an executable test", async () => {
  const { loadManifest } = await import("../../src/manifest/index.js");
  const fixture = createFixture();
  fixture.json("pagaqr.inventory.json", {
    requiredControls: [fixture.control.id, "required-but-absent"],
    artifacts: [fixture.control.test.path, fixture.control.mutant.path],
  });
  expect(() => loadManifest(fixture.root)).toThrow(/required-but-absent/);
});

test("checks bytes and rejects disabled aliased tests but not strings", async () => {
  const { loadManifest } = await import("../../src/manifest/index.js");
  const fixture = createFixture(`import { test as check } from "vitest";
const example = "test.skip";
check("accepts the approved value", () => { void example; });`);
  expect(loadManifest(fixture.root).controls).toHaveLength(1);
  fixture.write(
    fixture.control.test.path,
    'import { test as check } from "vitest"; check["only"]("accepts the approved value", () => {});',
  );
  expect(() => loadManifest(fixture.root)).toThrow(/SHA-256/);
  fixture.json("pagaqr.check.json", {
    version: 1,
    controls: [
      {
        ...fixture.control,
        test: { ...fixture.control.test, sha256: fixture.getHash(fixture.control.test.path) },
      },
    ],
  });
  expect(() => loadManifest(fixture.root)).toThrow(/only/);
});
