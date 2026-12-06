import { execFileSync } from "node:child_process";
import { existsSync, linkSync, mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { installationFile, PROGRESS_FILE } from "../../src/setup/state.js";

test("stores progress only in an ignored regular file and rejects linked or tracked state", () => {
  using folder = mkdtempDisposableSync(join(tmpdir(), "pagaqr-setup-test-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: folder.path, windowsHide: true });
  const file = join(folder.path, PROGRESS_FILE);
  git("init", "--quiet");
  const memory = installationFile(folder.path, PROGRESS_FILE);
  expect(() => memory.save(new Map())).toThrow("ignored by Git");
  expect(existsSync(file)).toBe(false);
  writeFileSync(join(folder.path, ".gitignore"), "/" + PROGRESS_FILE + "*\n");
  const facts = new Map([["pey.bankAccountId", "bank-id"]]);
  memory.save(facts);
  expect(memory.read()).toEqual(facts);
  linkSync(file, join(folder.path, "other"));
  expect(() => memory.read()).toThrow("Unsafe installation state");
  git("add", "-f", "--", PROGRESS_FILE);
  expect(() => memory.save(facts)).toThrow("ignored by Git");
});
