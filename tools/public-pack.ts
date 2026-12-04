import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const REPOSITORY = "git+https://github.com/pagaqr/pagaqr.git";
interface Manifest {
  name: string;
  version: string;
  private?: boolean;
  repository?: { url?: string };
  scripts?: { prepack?: string };
  publishConfig?: { access?: string; provenance?: boolean };
  exports?: unknown;
  bin?: Record<string, string>;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

function manifest(directory: string): Manifest {
  return JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as Manifest;
}

export function publishablePackages() {
  return ["packages", "apps", "tools"].flatMap((group) => {
    const parent = join(ROOT, group);
    return readdirSync(parent, { withFileTypes: true }).flatMap((entry) => {
      const directory = join(parent, entry.name);
      if (!entry.isDirectory() || !existsSync(join(directory, "package.json"))) return [];
      const data = manifest(directory);
      return data.private ? [] : [{ directory, manifest: data }];
    });
  });
}

function pack(directory: string, destination: string): void {
  const launcher = process.env["npm_execpath"];
  if (!launcher) throw new Error("Run packing through pnpm");
  const args = ["pack", "--pack-destination", destination];
  const options = { cwd: directory, windowsHide: true, stdio: "pipe" as const, timeout: 160_000 };
  if (/\.[cm]?js$/i.test(launcher)) execFileSync(process.execPath, [launcher, ...args], options);
  else execFileSync(launcher, args, { ...options, shell: /\.cmd$/i.test(launcher) });
}

function targets(exports: unknown): string[] {
  if (typeof exports === "string") return [exports];
  if (exports === null || typeof exports !== "object") return [];
  return Object.values(exports as Record<string, unknown>).flatMap(targets);
}

export function packPublicPackage(
  entry: ReturnType<typeof publishablePackages>[number],
  destination: string,
) {
  const expected = entry.manifest;
  if (
    !expected.scripts?.prepack ||
    expected.publishConfig?.access !== "public" ||
    expected.publishConfig.provenance !== true ||
    expected.repository?.url !== REPOSITORY
  ) {
    throw new Error("Public package lacks prepack, access, provenance or repository: " + expected.name);
  }
  pack(entry.directory, destination);
  const archives = readdirSync(destination).filter((name) => name.endsWith(".tgz"));
  const [filename] = archives;
  if (archives.length !== 1 || !filename) throw new Error("Expected exactly one public archive");
  execFileSync("tar", ["-xf", filename], { cwd: destination, stdio: "pipe" });
  const unpacked = join(destination, "package");
  const shipped = manifest(unpacked);
  if (shipped.name !== expected.name || shipped.version !== expected.version || shipped.private) {
    throw new Error("Archive manifest has an unexpected name, version or visibility");
  }
  const inventory = new Set(
    readdirSync(unpacked, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => relative(unpacked, join(entry.parentPath, entry.name)).replaceAll("\\", "/")),
  );
  const entrypoints = targets(shipped.exports);
  if (entrypoints.length === 0) throw new Error("Archive has no entrypoints");
  for (const item of [...entrypoints, ...Object.values(shipped.bin ?? {}), "LICENSE", "NOTICE"]) {
    if (!inventory.has(item.replace(/^\.\//, "")))
      throw new Error(expected.name + " archive is missing " + item);
  }
  for (const group of [shipped.dependencies, shipped.peerDependencies, shipped.optionalDependencies]) {
    if (Object.values(group ?? {}).some((version) => /^(workspace|catalog|file|link):/.test(version))) {
      throw new Error("Archive carries an unresolved workspace dependency");
    }
  }
  const archive = join(destination, filename);
  const sha256 = createHash("sha256").update(readFileSync(archive)).digest("hex");
  return {
    name: shipped.name,
    version: shipped.version,
    files: [...inventory].sort(),
    archive,
    unpacked,
    sha256,
  };
}

type SbomComponent = { group?: string; name?: string; version?: string };
const SBOM_PATH = "dist/sbom.cdx.json";

function componentName(component: SbomComponent | undefined): string {
  return component?.group ? component.group + "/" + component.name : (component?.name ?? "");
}

export function verifyReleaseSbom(path: string, expected: Manifest): void {
  const bom = JSON.parse(readFileSync(path, "utf8")) as {
    bomFormat?: string;
    specVersion?: string;
    metadata?: { component?: SbomComponent };
    components?: SbomComponent[];
  };
  const identity = bom.metadata?.component;
  if (
    bom.bomFormat !== "CycloneDX" ||
    bom.specVersion !== "1.6" ||
    componentName(identity) !== expected.name ||
    identity?.version !== expected.version
  ) {
    throw new Error("The SBOM belongs to a different package or version");
  }
  const components = new Set((bom.components ?? []).map(componentName));
  for (const dependency of Object.keys(expected.dependencies ?? {})) {
    if (!components.has(dependency))
      throw new Error("Missing production component in the SBOM: " + dependency);
  }
}

function prepareRelease(
  name: string | undefined,
  version: string | undefined,
  destination: string | undefined,
): void {
  const entry = publishablePackages().find((item) => item.manifest.name === name);
  if (
    !entry ||
    !version ||
    !destination ||
    entry.manifest.version !== version ||
    !/^0\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/.test(version) ||
    version.split("-")[0] === "0.0.0"
  ) {
    throw new Error("Choose an existing public package at its exact version between 0.0.1 and 1.0.0");
  }
  using scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-release-"));
  const archive = packPublicPackage(entry, scratch.path);
  const sbom = join(archive.unpacked, SBOM_PATH);
  verifyReleaseSbom(sbom, entry.manifest);
  const changelog = readFileSync(join(archive.unpacked, "CHANGELOG.md"), "utf8");
  const sections = changelog.split(/^## /m);
  const notes = sections.find(
    (section) => section.startsWith(version + "\n") || section.startsWith(version + "\r\n"),
  );
  if (!notes) throw new Error("Missing Changesets notes for the requested version");
  mkdirSync(destination, { recursive: true });
  copyFileSync(archive.archive, join(destination, "package.tgz"));
  copyFileSync(sbom, join(destination, "sbom.cdx.json"));
  writeFileSync(join(destination, "release-notes.md"), notes.slice(version.length).trim() + "\n");
  const source = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  if (process.env["GITHUB_SHA"] && process.env["GITHUB_SHA"] !== source)
    throw new Error("Unexpected release source SHA");
  const integrity = "sha512-" + createHash("sha512").update(readFileSync(archive.archive)).digest("base64");
  writeFileSync(
    join(destination, "release.json"),
    JSON.stringify({ name, version, sha: source, sha256: archive.sha256, integrity }) + "\n",
  );
  writeFileSync(join(destination, "package.tgz.sha256"), archive.sha256 + "  package.tgz\n");
  console.info(
    `${archive.name}@${archive.version}: ${String(archive.files.length)} files, SHA-256 ${archive.sha256}`,
  );
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  prepareRelease(process.argv[2], process.argv[3], process.argv[4]);
}
