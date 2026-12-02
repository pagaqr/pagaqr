import { execFileSync, spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { captureLocal } from "../src/capture-local.js";
import type { SecretVariable } from "../src/capture-store.js";
import type { MaskedTerminal } from "../src/masked-terminal.js";
import { build, PACKAGE } from "./support.js";

const SECRET = "pey_local_fixture_key_XYX222";
const key: SecretVariable = "PEY_API_KEY";

class Terminal extends EventEmitter {
  isTTY = true;
  isRaw = false;
  modes: boolean[] = [];
  paused = false;
  setRawMode(value: boolean) {
    this.isRaw = value;
    this.modes.push(value);
    return this;
  }
  pause() {
    this.paused = true;
    return this;
  }
  resume() {
    this.paused = false;
    return this;
  }
}

function git(project: string, ...args: string[]): void {
  execFileSync("git", args, { cwd: project, stdio: "ignore", windowsHide: true });
}

function fixture(ignored = true) {
  const scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-local-env-"));
  git(scratch.path, "init", "--quiet");
  const excludes = join(scratch.path, "empty-excludes");
  writeFileSync(excludes, "");
  git(scratch.path, "config", "core.excludesFile", excludes);
  if (ignored) writeFileSync(join(scratch.path, ".gitignore"), ".env.local\n");
  return scratch;
}

function capture(project: string, terminal: Terminal, prompt: () => void, variable: SecretVariable = key) {
  return captureLocal({ project, variable, terminal: terminal as unknown as MaskedTerminal, prompt });
}

function send(terminal: Terminal, text = SECRET + "\r") {
  const input = Buffer.from(text);
  terminal.emit("data", input);
  expect(input.every((byte) => byte === 0)).toBe(true);
}

test("masks terminal input and restores the mode after saving", async () => {
  using scratch = fixture();
  const terminal = new Terminal();
  const file = join(scratch.path, ".env.local");
  writeFileSync(file, "# keep\r\nFOO=existing");
  const result = await capture(scratch.path, terminal, () => {
    expect(terminal.isRaw).toBe(true);
    send(terminal, SECRET + "x\x7f\r");
  });
  expect(result).toBe("saved");
  expect(JSON.stringify(result)).not.toContain(SECRET);
  expect(terminal.modes).toEqual([true, false]);
  expect(terminal.paused).toBe(true);
  expect(terminal.eventNames()).toEqual([]);
  expect(readFileSync(file, "utf8")).toBe("# keep\r\nFOO=existing\nPEY_API_KEY=" + SECRET + "\n");
  if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600);
});

test("cancels on EOF and when terminal setup or restoration fails", async () => {
  using scratch = fixture();
  const file = join(scratch.path, ".env.local");
  const ended = new Terminal();
  expect(await capture(scratch.path, ended, () => ended.emit("end"))).toBe("cancelled");
  expect(ended.modes).toEqual([true, false]);
  const broken = new Terminal();
  const prompt = vi.fn();
  vi.spyOn(broken, "setRawMode").mockImplementation(() => {
    throw new Error("Synthetic setup failure");
  });
  expect(await capture(scratch.path, broken, prompt)).toBe("cancelled");
  expect(prompt).not.toHaveBeenCalled();
  const restoring = new Terminal();
  const setRaw = restoring.setRawMode.bind(restoring);
  vi.spyOn(restoring, "setRawMode").mockImplementation((value) => {
    if (!value) throw new Error("Synthetic restoration failure");
    return setRaw(value);
  });
  expect(await capture(scratch.path, restoring, () => send(restoring))).toBe("cancelled");
  expect(existsSync(file)).toBe(false);
  expect(restoring.eventNames()).toEqual([]);
});

test("requires a local terminal and keeps the canary out of both CLI streams", () => {
  using scratch = fixture();
  build();
  const entry = join(PACKAGE, "dist/capture-cli.js");
  const opts = {
    cwd: scratch.path,
    input: SECRET + "\n",
    encoding: "utf8" as const,
    windowsHide: true,
    timeout: 8000,
  };
  const pipe = spawnSync(process.execPath, [entry], opts);
  const argument = spawnSync(process.execPath, [entry, SECRET], opts);
  expect(pipe.status).toBe(2);
  expect(pipe.stderr).toContain("terminal local interactiva");
  expect(argument.status).toBe(2);
  expect(pipe.stdout + pipe.stderr + argument.stdout + argument.stderr).not.toContain(SECRET);
  expect(existsSync(join(scratch.path, ".env.local"))).toBe(false);
});

test("requires Git to exclude the secret path and rejects a tracked file", async () => {
  using scratch = fixture(false);
  const terminal = new Terminal();
  let prompts = 0;
  const prompt = () => {
    prompts++;
    send(terminal);
  };
  expect(await capture(scratch.path, terminal, prompt)).toBe("blocked");
  expect(existsSync(join(scratch.path, ".env.local"))).toBe(false);
  const file = join(scratch.path, ".env.local");
  writeFileSync(file, "KEEP=tracked\n");
  git(scratch.path, "add", "--", ".env.local");
  writeFileSync(join(scratch.path, ".gitignore"), ".env.local\n");
  expect(await capture(scratch.path, terminal, prompt)).toBe("blocked");
  expect(prompts).toBe(0);
  expect(readFileSync(file, "utf8")).toBe("KEEP=tracked\n");
});

test("rechecks the ignore rule after the human prompt", async () => {
  using scratch = fixture();
  const terminal = new Terminal();
  const result = await capture(scratch.path, terminal, () => {
    writeFileSync(join(scratch.path, ".gitignore"), "# removed while waiting\n");
    send(terminal);
  });
  expect(result).toBe("blocked");
  expect(existsSync(join(scratch.path, ".env.local"))).toBe(false);
});

test("leaves a full environment file unchanged when the key would cross the size limit", async () => {
  using scratch = fixture();
  const file = join(scratch.path, ".env.local");
  const before = Buffer.from("#" + "x".repeat(65_534) + "\n");
  writeFileSync(file, before);
  const terminal = new Terminal();
  expect(await capture(scratch.path, terminal, () => send(terminal))).toBe("blocked");
  expect(readFileSync(file)).toEqual(before);
});

test("leaves an existing setting and linked files alone", async () => {
  using scratch = fixture();
  const file = join(scratch.path, ".env.local");
  writeFileSync(file, "export PEY_API_KEY=existing\n");
  const terminal = new Terminal();
  expect(await capture(scratch.path, terminal, () => send(terminal))).toBe("exists");
  expect(readFileSync(file, "utf8")).toBe("export PEY_API_KEY=existing\n");
  for (const link of ["hard", "symbolic", "directory"]) {
    using owned = fixture();
    const target = join(owned.path, ".env.local");
    const outside = join(owned.path, "outside");
    writeFileSync(outside, "KEEP=unchanged\n");
    if (link === "hard") linkSync(outside, target);
    if (link === "symbolic") symlinkSync(outside, target, "file");
    if (link === "directory") mkdirSync(target);
    expect(await capture(owned.path, terminal, () => send(terminal))).toBe("blocked");
    expect(readFileSync(outside, "utf8")).toBe("KEEP=unchanged\n");
  }
});

test("redacts invalid, cancelled, oversized and successful webhook captures", async () => {
  using scratch = fixture();
  const terminal = new Terminal();
  const results: string[] = [];
  const hook = "whsec_" + Buffer.alloc(24, 13).toString("base64");
  for (const text of [
    SECRET + "$" + SECRET + "\r",
    "x".repeat(513) + "\r",
    SECRET + "\x03",
    SECRET + "\x1b\r",
  ]) {
    results.push(await capture(scratch.path, terminal, () => send(terminal, text)));
  }
  expect(results).toEqual(["blocked", "cancelled", "cancelled", "cancelled"]);
  expect(existsSync(join(scratch.path, ".env.local"))).toBe(false);
  expect(await capture(scratch.path, terminal, () => send(terminal, "x".repeat(512) + "\r"))).toBe("saved");
  results.push(
    await capture(scratch.path, terminal, () => send(terminal, hook + "\r"), "PEY_WEBHOOK_SECRET"),
  );
  expect(results.at(-1)).toBe("saved");
  expect(JSON.stringify(results)).not.toContain(SECRET);
  expect(JSON.stringify(results)).not.toContain(hook);
  expect(readFileSync(join(scratch.path, ".env.local"), "utf8")).toContain("PEY_WEBHOOK_SECRET=" + hook);
});

test("drains a rejected paste before restoring terminal echo", async () => {
  using scratch = fixture();
  for (const part of ["x".repeat(513), SECRET + "\x1b"]) {
    const terminal = new Terminal();
    const pending = capture(scratch.path, terminal, () => undefined);
    send(terminal, part);
    expect(terminal.isRaw).toBe(true);
    expect(terminal.modes).toEqual([true]);
    send(terminal, SECRET + "\r");
    expect(await pending).toBe("cancelled");
    expect(terminal.modes).toEqual([true, false]);
    expect(existsSync(join(scratch.path, ".env.local"))).toBe(false);
  }
});

test("refuses a webhook secret with missing padding", async () => {
  using scratch = fixture();
  const terminal = new Terminal();
  const complete = "whsec_" + Buffer.alloc(25, 13).toString("base64");
  const incomplete = complete.replace(/=+$/, "");
  expect(
    await capture(scratch.path, terminal, () => send(terminal, incomplete + "\r"), "PEY_WEBHOOK_SECRET"),
  ).toBe("blocked");
  expect(existsSync(join(scratch.path, ".env.local"))).toBe(false);
  expect(
    await capture(scratch.path, terminal, () => send(terminal, complete + "\r"), "PEY_WEBHOOK_SECRET"),
  ).toBe("saved");
});

test("insulates the Git check from another index and refuses a held capture lock", async () => {
  using scratch = fixture();
  const terminal = new Terminal();
  const lock = join(scratch.path, ".pagaqr-capture-lock");
  mkdirSync(lock);
  expect(await capture(scratch.path, terminal, () => send(terminal))).toBe("blocked");
  expect(existsSync(lock)).toBe(true);
  expect(existsSync(join(scratch.path, ".env.local"))).toBe(false);
  using other = fixture();
  vi.stubEnv("GIT_DIR", join(other.path, "unavailable"));
  vi.stubEnv("GIT_INDEX_FILE", join(other.path, "different-index"));
  try {
    expect(await capture(other.path, terminal, () => send(terminal))).toBe("saved");
  } finally {
    vi.unstubAllEnvs();
  }
});
