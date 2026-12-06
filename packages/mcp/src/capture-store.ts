import { spawnSync } from "node:child_process";
import {
  closeSync,
  constants,
  fchmodSync,
  fstatSync,
  fsyncSync,
  ftruncateSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  realpathSync,
  rmdirSync,
  writeSync,
} from "node:fs";
import type { Stats } from "node:fs";
import { join } from "node:path";
import { env, platform } from "node:process";
import { parseEnv } from "node:util";

export type SecretVariable = "PEY_API_KEY" | "PEY_WEBHOOK_SECRET";
export type SaveStatus = "saved" | "blocked" | "exists";
const DOTENV = ".env.local";
const LOCK = ".pagaqr-capture-lock";
const MAX_FILE_BYTES = 64 * 1024;
const GIT_ENV = new Set([
  "PATH",
  "PATHEXT",
  "SYSTEMROOT",
  "WINDIR",
  "HOME",
  "USERPROFILE",
  "HOMEDRIVE",
  "HOMEPATH",
  "TMP",
  "TEMP",
  "LANG",
  "LC_ALL",
  "LOCALAPPDATA",
]);

function runGit(root: string, args: string[]) {
  const environment = Object.fromEntries(
    Object.entries(env).filter(([key]) => GIT_ENV.has(key.toUpperCase())),
  );
  return spawnSync("git", ["--no-optional-locks", ...args], {
    cwd: root,
    env: { ...environment, LC_ALL: "C" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
    timeout: 5000,
  });
}

export function gitIgnores(root: string, path = DOTENV): boolean {
  // Tracked paths are excluded from ordinary check-ignore results.
  return runGit(root, ["check-ignore", "-q", "--", path]).status === 0;
}

export function gitWorkingTree(root: string): boolean {
  const result = runGit(root, ["rev-parse", "--is-inside-work-tree"]);
  if (result.status === 0) return result.stdout.trim() === "true";
  if (result.status === 128 && result.stderr.startsWith("fatal: not a git repository")) return false;
  throw new Error("Git could not inspect the working tree");
}

export function gitFileProtection(root: string, path: string): "ignored" | "tracked" | "unprotected" {
  const ignored = runGit(root, ["check-ignore", "-q", "--", path]);
  if (ignored.status === 0) return "ignored";
  if (ignored.status !== 1) throw new Error("Git could not inspect the ignore rules");
  const tracked = runGit(root, ["ls-files", "--error-unmatch", "--", path]);
  if (tracked.status === 0) return "tracked";
  if (tracked.status === 1) return "unprotected";
  throw new Error("Git could not inspect the index");
}

export function captureRoot(directory: string): string | undefined {
  try {
    const root = realpathSync(directory);
    return gitIgnores(root) ? root : undefined;
  } catch {
    return undefined;
  }
}

function existing(path: string): Stats | undefined {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

function regular(info: Stats): boolean {
  return info.isFile() && info.nlink === 1 && info.size <= MAX_FILE_BYTES;
}

function sameFile(a: Stats, b: Stats): boolean {
  return a.ino === b.ino && a.dev === b.dev && a.size === b.size && a.mtimeMs === b.mtimeMs;
}

function accepted(variable: SecretVariable, value: string): boolean {
  if (variable === "PEY_API_KEY")
    return value.length >= 8 && value.length <= 512 && !/[^A-Za-z0-9_./+=-]/.test(value);
  if (!/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  const encoded = value.slice(6);
  const decoded = Buffer.from(encoded, "base64");
  try {
    return decoded.length >= 24 && decoded.length <= 64 && decoded.toString("base64") === encoded;
  } finally {
    decoded.fill(0);
  }
}

function appendSetting(root: string, variable: SecretVariable, value: string): SaveStatus {
  const path = join(root, DOTENV);
  const original = existing(path);
  if (original && !regular(original)) return "blocked";
  const flags = constants.O_RDWR | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const fd = openSync(path, original ? flags : flags | constants.O_CREAT | constants.O_EXCL, 0o600);
  try {
    const opened = fstatSync(fd);
    if (!regular(opened) || (original && !sameFile(original, opened))) return "blocked";
    const source = Buffer.alloc(opened.size + 1);
    try {
      if (readSync(fd, source, 0, source.length, 0) !== opened.size) return "blocked";
      const previous = source.toString("utf8", 0, opened.size);
      if (Object.hasOwn(parseEnv(previous), variable)) return "exists";
      const prefix = previous && !previous.endsWith("\n") ? "\n" : "";
      const line = prefix + variable + "=" + value + "\n";
      if (
        opened.size + Buffer.byteLength(line) > MAX_FILE_BYTES ||
        parseEnv(previous + line)[variable] !== value
      )
        return "blocked";
      if (!gitIgnores(root)) return "blocked";
      const latest = lstatSync(path);
      if (!regular(latest) || !sameFile(opened, latest)) return "blocked";
      if (platform !== "win32") fchmodSync(fd, 0o600);
      const bytes = Buffer.from(line);
      let written = 0;
      try {
        // A Windows append-only handle cannot truncate a partial write.
        written = writeSync(fd, bytes, 0, bytes.length, opened.size);
        if (written !== bytes.length) throw new Error("Short local write");
        fsyncSync(fd);
      } catch {
        if (written > 0 && fstatSync(fd).size === opened.size + written) ftruncateSync(fd, opened.size);
        return "blocked";
      } finally {
        bytes.fill(0);
      }
      return "saved";
    } finally {
      source.fill(0);
    }
  } finally {
    closeSync(fd);
  }
}

export function saveLocalSecret(root: string, variable: SecretVariable, secret: Buffer): SaveStatus {
  const value = secret.toString("latin1");
  if (!accepted(variable, value)) return "blocked";
  try {
    if (!gitIgnores(root)) return "blocked";
    const lock = join(root, LOCK);
    mkdirSync(lock);
    try {
      return appendSetting(root, variable, value);
    } finally {
      rmdirSync(lock);
    }
  } catch {
    return "blocked";
  }
}
