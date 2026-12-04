import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

export class CheckDiagnostic extends Error {}

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function assertArtifactPath(relative: string): void {
  if (
    relative.split("/").some((part) => !/^[a-zA-Z0-9_.[\]-]+$/.test(part) || part === "." || part === "..")
  ) {
    throw new CheckDiagnostic("Invalid artifact path: expected a path relative to the project root");
  }
}

export function readCheckFile(root: string, relative: string): { path: string; bytes: Buffer } {
  assertArtifactPath(relative);
  const parts = relative.split("/");
  let resolved = realpathSync(root);
  for (const [index, part] of parts.entries()) {
    resolved = join(resolved, part);
    const stat = lstatSync(resolved);
    if (stat.isSymbolicLink() || (index === parts.length - 1 ? !stat.isFile() : !stat.isDirectory())) {
      throw new CheckDiagnostic(`Invalid artifact path: ${relative}`);
    }
  }
  return { path: resolved, bytes: readFileSync(resolved) };
}

export function jsonObject(value: unknown, label: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new CheckDiagnostic(`Invalid ${label}`);
  return value as Record<string, unknown>;
}

export function parseCheckJson(bytes: Buffer, label: string): Record<string, unknown> {
  const source = bytes.toString("utf8");
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch (cause) {
    if (cause instanceof SyntaxError) throw new CheckDiagnostic(`Invalid JSON in ${label}`);
    throw cause;
  }
  return jsonObject(value, label);
}

export function readCheckJson(root: string, relative: string): Record<string, unknown> {
  return parseCheckJson(readCheckFile(root, relative).bytes, relative);
}

export function nonemptyString(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) throw new CheckDiagnostic(`Invalid ${label}`);
  return value;
}

export function nonemptyStringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value) || value.length === 0) throw new CheckDiagnostic(`Invalid ${label}`);
  const strings = value.map((item) => nonemptyString(item, label));
  if (new Set(strings).size !== strings.length) throw new CheckDiagnostic(`Duplicate value in ${label}`);
  return strings;
}
