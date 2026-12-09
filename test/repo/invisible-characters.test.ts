import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");

// Characters a reader does not see but a compiler or an AI agent does: zero-width marks, bidirectional overrides
// and isolates (Trojan Source) and Unicode tag characters, which can carry hidden instructions. Written as escapes
// so this file passes its own check.
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u{E0000}-\u{E007F}]/u;

function offenders(files: readonly string[]): string[] {
  return files.filter((file) => INVISIBLE.test(readFileSync(join(ROOT, file), "utf8")));
}

// Breaks with: a zero-width space or a right-to-left override added to any versioned Markdown, workflow or source file.
test("no versioned text file carries invisible or bidirectional control characters", () => {
  const files = execSync("git ls-files -co --exclude-standard -z", { cwd: ROOT, encoding: "utf8" })
    .split("\0")
    .filter(
      (file) =>
        file !== "" && /\.(md|ts|tsx|mts|cts|js|mjs|cjs|json|jsonc|ya?ml|sql|sh|toml|txt)$/.test(file),
    )
    .filter((file) => existsSync(join(ROOT, file)));
  expect(files.length).toBeGreaterThan(50);
  expect(offenders(files)).toEqual([]);
});

test("the pattern catches each family it names", () => {
  for (const sample of ["a\u200Bb", "a\u202Eb", "a\u2066b", "a\u2063b", "\uFEFFa", "a\u{E0041}b"])
    expect(INVISIBLE.test(sample), JSON.stringify(sample)).toBe(true);
  expect(INVISIBLE.test("Ñandú, señal y café · México — 100 %")).toBe(false);
});
