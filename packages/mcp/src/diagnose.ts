import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync } from "node:fs";
import { basename, isAbsolute, join, relative, sep } from "node:path";

const PACKAGES = [
  "pagaqr",
  "@pagaqr/postgres",
  "@pagaqr/mysql",
  "@pagaqr/mongodb",
  "@pagaqr/dynamodb",
  "@pagaqr/express",
  "@pagaqr/checkout-react",
  "@pagaqr/check",
] as const;
const SECTIONS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"] as const;
const MAX_MANIFEST_BYTES = 256 * 1024;
const MISSING = { status: "missing" } as const;
const UNAVAILABLE = { status: "unavailable" } as const;
type Data = Record<string, unknown>;
type Metadata = typeof MISSING | typeof UNAVAILABLE | { status: "found"; manifest: Data };

function object(value: unknown): value is Data {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function inside(root: string, path: string): boolean {
  const fromRoot = relative(root, path);
  return !!fromRoot && fromRoot !== ".." && !fromRoot.startsWith(".." + sep) && !isAbsolute(fromRoot);
}

function readManifest(path: string, boundary: string, allowPackageDirectoryLink: boolean): Metadata {
  try {
    const resolved = realpathSync.native(path);
    if (!inside(boundary, resolved) || (!allowPackageDirectoryLink && resolved !== path)) return UNAVAILABLE;
    if (basename(resolved) !== "package.json") return UNAVAILABLE;
    if (!lstatSync(resolved).isFile()) return UNAVAILABLE;
    const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
    const fd = openSync(resolved, flags);
    try {
      const info = fstatSync(fd);
      if (
        !info.isFile() ||
        (!allowPackageDirectoryLink && info.nlink !== 1) ||
        info.size > MAX_MANIFEST_BYTES
      )
        return UNAVAILABLE;
      const buffer = Buffer.alloc(info.size + 1);
      const size = readSync(fd, buffer, 0, buffer.length, 0);
      if (size !== info.size) return UNAVAILABLE;
      const parsed: unknown = JSON.parse(buffer.toString("utf8", 0, size));
      return object(parsed) ? { status: "found", manifest: parsed } : UNAVAILABLE;
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "ENOENT" ? MISSING : UNAVAILABLE;
  }
}

export function readProjectManifest(root: string): Metadata {
  return readManifest(join(root, "package.json"), root, false);
}

function report(root: string) {
  const project = readProjectManifest(root);
  if (project.status !== "found") return { project: project.status, packages: [] };
  const modules = join(root, "node_modules");
  const packages = PACKAGES.flatMap((name) => {
    const declaredIn = SECTIONS.filter((section) => {
      const group = project.manifest[section];
      return object(group) && Object.hasOwn(group, name);
    });
    const installedManifest = readManifest(join(modules, name, "package.json"), modules, true);
    const installed =
      installedManifest.status === "found"
        ? installedManifest.manifest["name"] === name &&
          typeof installedManifest.manifest["version"] === "string"
          ? "present"
          : "unavailable"
        : installedManifest.status;
    return name === "pagaqr" || declaredIn.length || installed === "present"
      ? [{ name, declaredIn, installed }]
      : [];
  });
  return { project: "found", packages };
}

export function resolveProjectDirectory(directory: string): string | undefined {
  try {
    // Resolve the given path directly, without requiring separate grants for its ancestors.
    return realpathSync.native(directory);
  } catch {
    return undefined;
  }
}

export function diagnoseInstallation(root: string | undefined): () => ReturnType<typeof report> {
  return () => (root === undefined ? { project: "unavailable", packages: [] } : report(root));
}
