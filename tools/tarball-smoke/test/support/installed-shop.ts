import { execFileSync, execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { join, sep } from "node:path";
import { parse } from "yaml";

export const ROOT = join(import.meta.dirname, "..", "..", "..", "..");
const PACKAGES = { pagaqr: "pagaqr", "@pagaqr/postgres": "postgres", "@pagaqr/check": "check" };
type PackageName = keyof typeof PACKAGES;
type Dependencies = Record<string, string>;
type Archive = { declaration: string; sha256: string };

export function sha(file: string, algorithm = "sha256", encoding: "hex" | "base64" = "hex"): string {
  return createHash(algorithm).update(readFileSync(file)).digest(encoding);
}

function pnpm(args: string[], cwd: string): void {
  const executable = process.env["npm_execpath"];
  if (!executable) throw new Error("Run the tarball smoke through pnpm");
  const options = { cwd, stdio: "pipe" as const, windowsHide: true, timeout: 120_000 };
  if (/\.[cm]?js$/i.test(executable)) execFileSync(process.execPath, [executable, ...args], options);
  else execFileSync(executable, args, options);
}

export function archiveFromDependency(shop: string, declaration: string): string {
  const archive = declaration.replace(/^file:\.\.\/archives\//, "");
  const isFilename = !archive.includes("/") && !archive.includes("\\");
  if (archive === declaration || !isFilename || !archive.endsWith(".tgz")) {
    throw new Error("The store only installs local tarballs");
  }
  return join(shop, "..", "archives", archive);
}

export function assertArchiveHash(path: string, expected: string): void {
  if (sha(path) !== expected) throw new Error("Local tarball SHA-256 mismatch");
}

export function run(command: string, cwd: string, env = process.env): string {
  return execSync(command, {
    cwd,
    env,
    encoding: "utf8",
    stdio: "pipe",
    timeout: 120_000,
    windowsHide: true,
  });
}

export function pack(root: string): Record<PackageName, Archive> {
  const destination = join(root, "archives");
  mkdirSync(destination);
  const archiveEntries = (Object.keys(PACKAGES) as PackageName[]).map((id) => {
    const source = join(ROOT, "packages", PACKAGES[id]);
    pnpm(["run", "build"], source);
    const old = new Set(readdirSync(destination));
    pnpm(["pack", "--pack-destination", destination], source);
    const archives = readdirSync(destination).filter((name) => !old.has(name) && name.endsWith(".tgz"));
    const [file] = archives;
    if (archives.length !== 1 || !file) throw new Error(`Expected one tarball for ${id}`);
    return [id, { declaration: `file:../archives/${file}`, sha256: sha(join(destination, file)) }] as const;
  });
  return Object.fromEntries(archiveEntries) as Record<PackageName, Archive>;
}

export function prepareShop(
  root: string,
  mode: "development" | "production",
  archives: ReturnType<typeof pack>,
  env: NodeJS.ProcessEnv,
) {
  const storePath = join(root, mode);
  mkdirSync(storePath);
  const store = realpathSync.native(storePath);
  if (store.startsWith(realpathSync.native(ROOT) + sep)) {
    throw new Error("The consumer must be outside the workspace");
  }
  const { catalog } = parse(readFileSync(join(ROOT, "pnpm-workspace.yaml"), "utf8")) as {
    catalog: { pg: string; vitest: string };
  };
  const development = mode === "development";
  if (development) cpSync(join(ROOT, "tools/tarball-smoke/fixtures/store"), store, { recursive: true });
  const dependencies: Dependencies = {
    pagaqr: archives.pagaqr.declaration,
    "@pagaqr/postgres": archives["@pagaqr/postgres"].declaration,
    pg: catalog.pg,
  };
  const devDependencies: Dependencies = development
    ? { "@pagaqr/check": archives["@pagaqr/check"].declaration, vitest: catalog.vitest }
    : {};
  const packageFiles = Object.entries({ ...dependencies, ...devDependencies })
    .filter((pair): pair is [PackageName, string] => Object.hasOwn(archives, pair[0]))
    .map(([id, declaration]) => ({
      id,
      declaration,
      file: archiveFromDependency(store, declaration),
      sha256: archives[id].sha256,
    }));
  for (const artifact of packageFiles) assertArchiveHash(artifact.file, artifact.sha256);
  writeFileSync(
    join(store, "package.json"),
    JSON.stringify({ private: true, type: "module", dependencies, devDependencies }),
  );
  run(
    "npm install --ignore-scripts --no-audit --no-fund --prefer-online" + (development ? "" : " --omit=dev"),
    store,
    env,
  );
  return { store, packageFiles };
}

export function auditRegistry(shop: ReturnType<typeof prepareShop>, env: NodeJS.ProcessEnv): string {
  const manifest = join(shop.store, "package.json");
  const original = readFileSync(manifest);
  const parsed = JSON.parse(original.toString("utf8")) as Record<string, unknown>;
  // npm audits peer edges by their spec. Point only the local peers at the same tarballs the store installed.
  const overrides = Object.fromEntries(shop.packageFiles.map(({ id }) => [id, `$${id}`]));
  try {
    writeFileSync(manifest, JSON.stringify({ ...parsed, overrides }));
    return run("npm audit signatures --prefer-online --no-color", shop.store, env);
  } finally {
    writeFileSync(manifest, original);
  }
}
