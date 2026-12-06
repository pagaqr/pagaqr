import { randomUUID } from "node:crypto";
import {
  constants,
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { gitIgnores } from "../capture-store.js";

export const PROGRESS_FILE = ".pagaqr-setup.json";
export const PRIVATE_FILE = ".env.pagaqr-setup.json";
const MAX_BYTES = 64 * 1024;

function missing(cause: unknown): boolean {
  return cause instanceof Error && "code" in cause && cause.code === "ENOENT";
}

function read(root: string, name: string): Map<string, string> {
  const file = join(root, name);
  let fd: number;
  try {
    fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  } catch (cause) {
    if (missing(cause)) return new Map();
    throw cause;
  }
  try {
    const atPath = lstatSync(file);
    const opened = fstatSync(fd);
    if (
      !gitIgnores(root, name) ||
      !atPath.isFile() ||
      !opened.isFile() ||
      opened.nlink !== 1 ||
      opened.ino !== atPath.ino ||
      opened.dev !== atPath.dev ||
      opened.size > MAX_BYTES
    )
      throw new Error("Unsafe installation state");
    const data: unknown = JSON.parse(readFileSync(fd, "utf8"));
    if (data === null || typeof data !== "object" || Array.isArray(data))
      throw new Error("Invalid installation state");
    const fields = Object.entries(data as Record<string, unknown>);
    if (fields.some(([, value]) => typeof value !== "string")) throw new Error("Invalid installation state");
    return new Map(fields as [string, string][]);
  } finally {
    closeSync(fd);
  }
}

export function installationFile(root: string, name: typeof PROGRESS_FILE | typeof PRIVATE_FILE) {
  return {
    read: () => read(root, name),
    save(values: ReadonlyMap<string, string>) {
      if (!gitIgnores(root, name)) throw new Error("Installation file must be ignored by Git");
      read(root, name);
      const scratch = name + "." + randomUUID();
      if (!gitIgnores(root, scratch)) throw new Error("Temporary installation file must be ignored by Git");
      const content = JSON.stringify(Object.fromEntries(values)) + "\n";
      if (Buffer.byteLength(content) > MAX_BYTES) throw new Error("Installation state is too large");
      writeFileSync(join(root, scratch), content, { flag: "wx", mode: 0o600 });
      if (!gitIgnores(root, name)) throw new Error("Installation file must be ignored by Git");
      renameSync(join(root, scratch), join(root, name));
    },
  };
}
