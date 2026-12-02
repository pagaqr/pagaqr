import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { buildCheck } from "../support/check-build.js";
import { createFixture } from "../support/check-fixture.js";

test("leaves an incomplete journal when the mutation process exits mid-run", () => {
  const packageDir = buildCheck();
  const fixture = createFixture();
  const before = fixture.getHash("tests/subject.ts");
  const child = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
      import { writeSync } from "node:fs";
      import { loadManifest } from "./dist/manifest/index.js";
      import { mutateControl } from "./dist/mutants/index.js";
      const manifest = loadManifest(process.argv[1]);
      let runs = 0;
      await mutateControl(manifest, manifest.controls[0], async (copy) => {
        if (++runs === 1) return { code: 0, status: "passed", assertion: "", executedTests: 1 };
        writeSync(1, copy);
        process.exit(23);
      });
    `,
      fixture.root,
    ],
    { cwd: packageDir, encoding: "utf8" },
  );
  expect(child.status, child.stderr).toBe(23);
  const copy = child.stdout;
  expect(JSON.parse(readFileSync(join(copy, ".pagaqr-mutation-status.json"), "utf8"))).toMatchObject({
    state: "mutating",
    paths: ["tests/subject.ts", "tests/secondary.ts"],
  });
  expect(existsSync(join(copy, ".pagaqr-mutation-evidence.json"))).toBe(false);
  expect(readFileSync(join(copy, "tests/subject.ts"), "utf8")).toContain('return value !== "allowed"');
  expect(fixture.getHash("tests/subject.ts")).toBe(before);
}, 15_000);

test("rejects mutation reentry for the same project", async () => {
  const { loadManifest } = await import("../../src/manifest/index.js");
  const { mutateControl } = await import("../../src/mutants/index.js");
  const fixture = createFixture();
  const manifest = loadManifest(fixture.root);
  const config = { code: 1, status: "missing", assertion: "", executedTests: 0 } as const;
  const outer = mutateControl(manifest, fixture.control, async () => {
    await expect(mutateControl(manifest, fixture.control, () => Promise.resolve(config))).rejects.toThrow(
      /already running/,
    );
    return config;
  });
  await expect(outer).resolves.toMatchObject({ status: "control-failed" });
});

test("rejects a mutation that leaves an extra fixture path", async () => {
  const { writeFileSync } = await import("node:fs");
  const { loadManifest } = await import("../../src/manifest/index.js");
  const { mutateControl } = await import("../../src/mutants/index.js");
  const fixture = createFixture();
  let runs = 0;
  const outcome = mutateControl(loadManifest(fixture.root), fixture.control, (copy) => {
    if (++runs === 1) return Promise.resolve({ code: 0, status: "passed", assertion: "", executedTests: 1 });
    writeFileSync(join(copy, "unexpected.txt"), "changed by the fixture");
    return Promise.resolve({
      code: 1,
      status: "assertion",
      assertion: "AssertionError: fixture failed",
      executedTests: 1,
    });
  });
  await expect(outcome).rejects.toThrow(/paths/);
});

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
        ? { code: 0, status: "passed", assertion: "", executedTests: 1 }
        : { code: 1, status: "assertion", assertion: "AssertionError: fixture failed", executedTests: 1 },
    ),
  );
  await expect(outcome).resolves.toMatchObject({ restored: true });
  const result = await outcome;
  expect(result.status).toBe("detected");
  expect(result.restored).toBe(true);
  expect(readFileSync(join(result.copy, "tests/subject.ts"))).toEqual(bytes);
  expect(readFileSync(join(result.copy, "tests/secondary.ts"))).toEqual(secondary);
});

test("keeps an interrupted mutation identifiable and restores bytes after a runner error", async () => {
  const { loadManifest } = await import("../../src/manifest/index.js");
  const { mutateControl } = await import("../../src/mutants/index.js");
  const fixture = createFixture();
  let runs = 0;
  let activeJournal: unknown;
  const result = await mutateControl(loadManifest(fixture.root), fixture.control, (copy) => {
    if (++runs === 1) return Promise.resolve({ code: 0, status: "passed", assertion: "", executedTests: 1 });
    activeJournal = JSON.parse(readFileSync(join(copy, ".pagaqr-mutation-status.json"), "utf8"));
    return Promise.reject(new Error("fixture runner interrupted"));
  });
  expect(activeJournal).toMatchObject({
    state: "mutating",
    paths: ["tests/subject.ts", "tests/secondary.ts"],
  });
  expect(result.status).toBe("setup");
  expect(JSON.parse(readFileSync(join(result.copy, ".pagaqr-mutation-status.json"), "utf8"))).toMatchObject({
    state: "restored",
  });
  expect(result.hashes.every(({ before, restored }) => before === restored)).toBe(true);
});

test("rejects edits outside the fixture and absent anchors before invoking the runner", async () => {
  const { loadManifest } = await import("../../src/manifest/index.js");
  const { mutateControl } = await import("../../src/mutants/index.js");
  for (const path of ["../outside.ts", "tests/subject.ts"]) {
    const fixture = createFixture();
    fixture.json("mutant.json", {
      files: [fixture.control.test.path, "tests/subject.ts"],
      edits: [{ path, before: "not the original", after: "after" }],
    });
    fixture.json("pagaqr.check.json", {
      version: 1,
      controls: [
        { ...fixture.control, mutant: { ...fixture.control.mutant, sha256: fixture.getHash("mutant.json") } },
      ],
    });
    const manifest = loadManifest(fixture.root);
    const [control] = manifest.controls;
    if (!control) throw new Error("fixture control missing");
    let called = false;
    await expect(
      mutateControl(manifest, control, () => {
        called = true;
        return Promise.resolve({ code: 0, status: "passed", assertion: "", executedTests: 1 });
      }),
    ).rejects.toThrow(/declared source|anchor/);
    expect(called).toBe(false);
  }
});
