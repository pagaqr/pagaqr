import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function readCheckFile(root: string, relative: string): { path: string; bytes: Buffer } {
  const parts = relative.split("/");
  if (parts.some((part) => !/^[a-zA-Z0-9_.-]+$/.test(part) || part === "." || part === "..")) {
    throw new Error(`Invalid artifact path: ${relative}`);
  }
  let resolved = realpathSync(root);
  for (const [index, part] of parts.entries()) {
    resolved = join(resolved, part);
    const stat = lstatSync(resolved);
    if (stat.isSymbolicLink() || (index === parts.length - 1 ? !stat.isFile() : !stat.isDirectory())) {
      throw new Error(`Invalid artifact path: ${relative}`);
    }
  }
  return { path: resolved, bytes: readFileSync(resolved) };
}

export function jsonObject(value: unknown, label: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new Error(`Invalid ${label}`);
  return value as Record<string, unknown>;
}

export function readCheckJson(root: string, relative: string): Record<string, unknown> {
  return jsonObject(JSON.parse(readCheckFile(root, relative).bytes.toString("utf8")), relative);
}

export function nonemptyString(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`Invalid ${label}`);
  return value;
}

export function nonemptyStringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error(`Invalid ${label}`);
  const strings = value.map((item) => nonemptyString(item, label));
  if (new Set(strings).size !== strings.length) throw new Error(`Duplicate value in ${label}`);
  return strings;
}
