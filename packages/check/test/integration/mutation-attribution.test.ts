import { expect, test } from "vitest";
import { createFixture } from "../support/check-fixture.js";

test("rejects an unrelated failure as mutation evidence", async () => {
  const { loadManifest } = await import("../../src/manifest/index.js");
  const { mutateControl } = await import("../../src/mutants/index.js");
  const fixture = createFixture();
  const manifest = loadManifest(fixture.root);
  let runs = 0;
  const result = await mutateControl(manifest, fixture.control, () =>
    Promise.resolve(
      ++runs === 1
        ? { code: 0, status: "passed", assertion: "" }
        : { code: 1, status: "unrelated", assertion: "" },
    ),
  );
  expect(result.status).toBe("unrelated");
  expect(result.restored).toBe(true);
});
