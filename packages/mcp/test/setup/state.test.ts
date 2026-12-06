import { execFileSync } from "node:child_process";
import { existsSync, linkSync, mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { installationFile, installationRefusal, PROGRESS_FILE } from "../../src/setup/state.js";
import { runSetup } from "../../src/setup/run.js";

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

test.each([
  ["a directory outside Git", false, "", undefined, "git init"],
  ["an unignored secrets file", true, "/.pagaqr-setup.json*\n", undefined, "/.env.pagaqr-setup.json*"],
  ["an unignored progress file", true, "/.env.pagaqr-setup.json*\n", undefined, "/.pagaqr-setup.json*"],
  [
    "a tracked secrets file",
    true,
    "/.env.pagaqr-setup.json*\n/.pagaqr-setup.json*\n",
    ".env.pagaqr-setup.json",
    "git rm --cached -- .env.pagaqr-setup.json",
  ],
] as const)(
  "explains how to fix %s before asking for input",
  async (_, initialize, ignore, tracked, remedy) => {
    using folder = mkdtempDisposableSync(join(tmpdir(), "pagaqr-setup-git-"));
    const git = (...args: string[]) => execFileSync("git", args, { cwd: folder.path, windowsHide: true });
    if (initialize) git("init", "--quiet");
    if (tracked) {
      writeFileSync(join(folder.path, tracked), "{}");
      git("add", "--", tracked);
    }
    if (ignore) writeFileSync(join(folder.path, ".gitignore"), ignore);
    const messages: string[] = [];
    const code = await runSetup({
      stdinTTY: true,
      stdoutTTY: true,
      env: {},
      args: [],
      signal: new AbortController().signal,
      projectDir: folder.path,
      fetch: () => Promise.reject(new Error("Unexpected network request")),
      terminal: {
        write: (line) => messages.push(line),
        read: () => Promise.reject(new Error("Unexpected question")),
      },
      open() {
        const refusal = installationRefusal(folder.path);
        if (!refusal) throw new Error("Unexpected project opening failure");
        return { refusal };
      },
    });
    expect(code).toBe(1);
    expect(messages).toHaveLength(2);
    expect(messages[1]).toContain(remedy);
  },
);
