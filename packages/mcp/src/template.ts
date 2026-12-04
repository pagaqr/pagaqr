import {
  closeSync,
  fstatSync,
  mkdirSync,
  openSync,
  lstatSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import type { Stats } from "node:fs";
import { join } from "node:path";
import { usesCatalogue } from "./catalogue.js";
import { readProjectManifest } from "./diagnose.js";

export const TEMPLATE_DIRECTORY = "pagaqr-installation";
type TemplateStatus = "prepared" | "conflict" | "dependency_outside_catalogue" | "unavailable";

// The package ships a snapshot of the demo source. Applying it never executes the store.
function templateFiles(): Readonly<Record<string, string>> {
  return JSON.parse(readFileSync(new URL("../dist/next-postgres.json", import.meta.url), "utf8")) as Record<
    string,
    string
  >;
}

function currentDirectory(path: string): Stats | undefined {
  const stat = lstatSync(path);
  return stat.isDirectory() && realpathSync(path) === path ? stat : undefined;
}

function sameIdentity(current: Stats, original: Stats): boolean {
  return current.dev === original.dev && current.ino === original.ino;
}

function sameDirectory(path: string, original: Stats): boolean {
  const current = currentDirectory(path);
  return current !== undefined && sameIdentity(current, original);
}

interface CreatedEntry {
  readonly path: string;
  readonly identity: Stats;
  readonly parent: string;
  readonly directory: boolean;
}

function directoryGuard(
  destination: string,
  directories: ReadonlyMap<string, Stats>,
  relative: string,
): void {
  const segments = relative ? relative.split("/") : [];
  for (let length = 0; length <= segments.length; length++) {
    const name = segments.slice(0, length).join("/");
    const identity = directories.get(name);
    if (!identity || !sameDirectory(join(destination, name), identity)) {
      throw new Error("Template directory changed");
    }
  }
}

function writeTemplate(root: string): TemplateStatus {
  const project = readProjectManifest(root);
  if (project.status !== "found") return "unavailable";
  if (!usesCatalogue(project.manifest)) return "dependency_outside_catalogue";
  const files = templateFiles();
  const directory = join(root, TEMPLATE_DIRECTORY);
  try {
    mkdirSync(directory, { mode: 0o700 });
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "EEXIST" ? "conflict" : "unavailable";
  }
  const original = currentDirectory(directory);
  if (!original) return "unavailable";
  const owned: CreatedEntry[] = [];
  const directories = new Map([["", original]]);
  try {
    for (const [name, contents] of Object.entries(files)) {
      const segments = name.split("/");
      if (
        segments.some(
          (part) => !/^(?:[A-Za-z0-9._-]+|\[[A-Za-z0-9_-]+\])$/.test(part) || part === "." || part === "..",
        )
      ) {
        throw new Error("Invalid packaged template path");
      }
      let parent = "";
      for (const part of segments.slice(0, -1)) {
        directoryGuard(directory, directories, parent);
        const relative = parent ? parent + "/" + part : part;
        if (!directories.has(relative)) {
          const path = join(directory, relative);
          mkdirSync(path, { mode: 0o700 });
          const identity = currentDirectory(path);
          if (!identity) throw new Error("Template directory changed");
          directories.set(relative, identity);
          owned.push({ path, identity, parent, directory: true });
        }
        parent = relative;
      }
      directoryGuard(directory, directories, parent);
      const output = join(directory, name);
      const fd = openSync(output, "wx", 0o600);
      try {
        owned.push({ path: output, identity: fstatSync(fd), parent, directory: false });
        writeFileSync(fd, contents);
      } finally {
        closeSync(fd);
      }
    }
    return "prepared";
  } catch {
    for (const { path, identity, parent, directory: isDirectory } of owned.reverse()) {
      directoryGuard(directory, directories, parent);
      const current = lstatSync(path, { throwIfNoEntry: false });
      if (!current || !sameIdentity(current, identity)) continue;
      if (isDirectory) rmdirSync(path);
      else unlinkSync(path);
    }
    if (sameDirectory(directory, original)) rmdirSync(directory);
    return "unavailable";
  }
}

export function bindTemplate(root: string | undefined): () => TemplateStatus {
  if (root === undefined) return () => "unavailable";
  try {
    const identity = currentDirectory(root);
    if (!identity) return () => "unavailable";
    return () => {
      try {
        return sameDirectory(root, identity) ? writeTemplate(root) : "unavailable";
      } catch {
        return "unavailable";
      }
    };
  } catch {
    return () => "unavailable";
  }
}
