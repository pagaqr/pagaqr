import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const dependencyDirectory = fileURLToPath(new URL("../../../../node_modules/", import.meta.url));

export function createFixture(
  testSource = `import { expect, test } from "vitest";
import { approved } from "./subject.js";
test("accepts the approved value", () => { expect(approved("allowed")).toBe(true); });
`,
  before = 'return value === "allowed"',
  after = 'return value !== "allowed"',
) {
  // Canonical path, as loadManifest resolves it: on macOS the temporary directory is a symlink.
  const root = realpathSync(mkdtempSync(join(tmpdir(), "pagaqr-check-test-")));
  mkdirSync(join(root, "tests"));
  const write = (path: string, contents: string) => writeFileSync(join(root, path), contents);
  const json = (path: string, data: unknown) => write(path, JSON.stringify(data));
  const getHash = (path: string) =>
    createHash("sha256")
      .update(readFileSync(join(root, path)))
      .digest("hex");
  const caseName = "accepts the approved value";
  const testPath = "tests/subject.test.ts";
  const mutantPath = "mutant.json";
  write("package.json", '{"type":"module"}');
  write("tests/subject.ts", "\uFEFFexport function approved(value: string) {\r\n  " + before + ";\r\n}\r\n");
  write("tests/secondary.ts", '\uFEFFexport const secondary = "before";\r\n');
  write(testPath, testSource);
  json(mutantPath, {
    files: ["package.json", testPath, "tests/subject.ts", "tests/secondary.ts"],
    edits: [
      { path: "tests/subject.ts", before, after },
      { path: "tests/secondary.ts", before: '"before"', after: '"after"' },
    ],
  });
  const control = {
    id: "approve-only-allowed-value",
    references: ["CWE-20"],
    test: { path: testPath, sha256: getHash(testPath), name: caseName },
    mutant: { path: mutantPath, sha256: getHash(mutantPath) },
  };
  json("pagaqr.inventory.json", { requiredControls: [control.id], artifacts: [testPath, mutantPath] });
  json("pagaqr.check.json", { version: 1, controls: [control] });
  symlinkSync(
    dependencyDirectory,
    join(root, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );
  return { root, control, write, json, getHash };
}
