import { expect, test } from "vitest";
import { createFixture } from "../support/check-fixture.js";

test("rejects skip, todo and expected failures on declared tests", async () => {
  const { loadManifest } = await import("../../src/manifest/index.js");
  for (const modifier of ["skip", "todo", "fails"]) {
    const fixture = createFixture(
      'import { test as check } from "vitest"; check["' + modifier + '"]("pending case", () => {});',
    );
    expect(() => loadManifest(fixture.root), modifier).toThrow(modifier);
  }
});

test("reports a missing artifact inside the fixture", async () => {
  const { loadManifest } = await import("../../src/manifest/index.js");
  const fixture = createFixture();
  const test = { ...fixture.control.test, path: "tests/missing.test.ts" };
  fixture.json("pagaqr.check.json", { version: 1, controls: [{ ...fixture.control, test }] });
  fixture.json("pagaqr.inventory.json", {
    requiredControls: [fixture.control.id],
    artifacts: [test.path, fixture.control.mutant.path],
  });
  expect(() => loadManifest(fixture.root)).toThrow(/missing\.test\.ts/);
});

test("requires a unique pending control with an owner and positive phase", async () => {
  const { loadManifest } = await import("../../src/manifest/index.js");
  const fixture = createFixture();
  const pending = { id: "future-risk-control", owner: "integration", phase: 4 };
  for (const pendingControls of [
    [{ ...pending, id: fixture.control.id }],
    [pending, pending],
    [{ ...pending, owner: "" }],
    [{ ...pending, phase: 0 }],
  ]) {
    fixture.json("pagaqr.inventory.json", {
      requiredControls: [fixture.control.id],
      artifacts: [fixture.control.test.path, fixture.control.mutant.path],
      pendingControls,
    });
    expect(() => loadManifest(fixture.root)).toThrow(/unique id, owner and positive phase/);
  }
});

test("rejects a junction inside the artifact root", async () => {
  const { symlinkSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { loadManifest } = await import("../../src/manifest/index.js");
  const fixture = createFixture();
  symlinkSync(
    join(fixture.root, "tests"),
    join(fixture.root, "alias"),
    process.platform === "win32" ? "junction" : "dir",
  );
  const test = { ...fixture.control.test, path: "alias/subject.test.ts" };
  fixture.json("pagaqr.check.json", { version: 1, controls: [{ ...fixture.control, test }] });
  fixture.json("pagaqr.inventory.json", {
    requiredControls: [fixture.control.id],
    artifacts: [test.path, fixture.control.mutant.path],
  });
  expect(() => loadManifest(fixture.root)).toThrow(/Invalid artifact path/);
});

test("rejects duplicate controls, orphan artifacts and parent paths", async () => {
  const { loadManifest } = await import("../../src/manifest/index.js");
  const fixture = createFixture();
  fixture.json("pagaqr.check.json", { version: 1, controls: [fixture.control, fixture.control] });
  expect(() => loadManifest(fixture.root)).toThrow(/duplicate control/);
  fixture.json("pagaqr.check.json", { version: 1, controls: [fixture.control] });
  fixture.json("pagaqr.inventory.json", {
    requiredControls: [fixture.control.id],
    artifacts: [fixture.control.test.path, fixture.control.mutant.path, "orphan.json"],
  });
  expect(() => loadManifest(fixture.root)).toThrow(/orphan/);
  fixture.json("pagaqr.check.json", {
    version: 1,
    controls: [{ ...fixture.control, test: { ...fixture.control.test, path: "../subject.test.ts" } }],
  });
  expect(() => loadManifest(fixture.root)).toThrow(/Invalid artifact path/);
});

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
