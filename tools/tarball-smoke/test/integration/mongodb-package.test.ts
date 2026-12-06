import { execFileSync, execSync, spawnSync } from "node:child_process";
import { mkdtempDisposableSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { parse } from "yaml";

// The MongoDB adapter as a store installs it: from its packed tarball, in a clean project outside the
// workspace, next to the SDK's tarball and the driver of the catalog as its peer.
const ROOT = join(import.meta.dirname, "..", "..", "..", "..");
const TSC = join(ROOT, "node_modules", "typescript", "bin", "tsc");
const { catalog } = parse(readFileSync(join(ROOT, "pnpm-workspace.yaml"), "utf8")) as {
  catalog: { mongodb: string };
};
let consumer: ReturnType<typeof mkdtempDisposableSync> | undefined;
const archives: Record<string, string> = {};

function directory(): string {
  if (!consumer) throw new Error("The isolated consumer is not prepared");
  return consumer.path;
}

function pnpm(args: string[], cwd: string): string {
  const cli = process.env["npm_execpath"];
  if (!cli) throw new Error("Run the tarball smoke through pnpm");
  const options = {
    cwd,
    encoding: "utf8" as const,
    stdio: "pipe" as const,
    windowsHide: true,
    timeout: 120_000,
  };
  if (/\.[cm]?js$/i.test(cli)) return execFileSync(process.execPath, [cli, ...args], options);
  return execFileSync(cli, args, options);
}

beforeAll(() => {
  consumer = mkdtempDisposableSync(join(tmpdir(), "pagaqr-mongodb-installed-"));
  for (const [name, folder] of [
    ["pagaqr", "pagaqr"],
    ["@pagaqr/mongodb", "mongodb"],
  ] as const) {
    const source = join(ROOT, "packages", folder);
    pnpm(["run", "build"], source);
    const before = new Set(readdirSync(directory()));
    pnpm(["pack", "--pack-destination", directory()], source);
    const packed = readdirSync(directory()).filter((file) => file.endsWith(".tgz") && !before.has(file));
    const [archive] = packed;
    if (packed.length !== 1 || !archive) throw new Error("Expected one local archive for " + name);
    archives[name] = archive;
  }
  writeFileSync(
    join(directory(), "package.json"),
    JSON.stringify({
      private: true,
      type: "module",
      dependencies: {
        pagaqr: "file:./" + archives["pagaqr"],
        "@pagaqr/mongodb": "file:./" + archives["@pagaqr/mongodb"],
        mongodb: catalog.mongodb,
      },
    }),
  );
  execSync("npm install --ignore-scripts --no-audit --no-fund --prefer-offline", {
    cwd: directory(),
    stdio: "pipe",
    windowsHide: true,
    timeout: 120_000,
  });
}, 180_000);

afterAll(() => consumer?.remove());

function packedManifest(): Record<string, unknown> {
  const listing = execFileSync("tar", ["-xOzf", archives["@pagaqr/mongodb"] ?? "", "package/package.json"], {
    cwd: directory(),
    encoding: "utf8",
  });
  return JSON.parse(listing) as Record<string, unknown>;
}

test("packs the build entry and its type declarations, with the catalog's driver as a peer", () => {
  const files = execFileSync("tar", ["-tzf", archives["@pagaqr/mongodb"] ?? ""], {
    cwd: directory(),
    encoding: "utf8",
  }).split(/\r?\n/);
  expect(files).toEqual(expect.arrayContaining(["package/dist/index.js", "package/dist/index.d.ts"]));
  expect(files.filter((file) => file.includes("/test/") || file.endsWith(".ts.map"))).toEqual([]);
  const manifest = packedManifest();
  const sdk = JSON.parse(readFileSync(join(ROOT, "packages/pagaqr/package.json"), "utf8")) as {
    version: string;
  };
  expect(manifest["peerDependencies"]).toEqual({ mongodb: catalog.mongodb, pagaqr: "^" + sdk.version });
  expect(manifest["dependencies"]).toBeUndefined();
  expect(JSON.stringify(manifest)).not.toMatch(/workspace:|catalog:/);
});

test("installs the adapter from the local tarball and imports it from its public root", () => {
  const lock = JSON.parse(readFileSync(join(directory(), "package-lock.json"), "utf8")) as {
    packages: Record<string, { resolved?: string; version?: string }>;
  };
  expect(lock.packages["node_modules/@pagaqr/mongodb"]?.resolved).toBe("file:" + archives["@pagaqr/mongodb"]);
  expect(lock.packages["node_modules/mongodb"]?.version).toBe(catalog.mongodb);
  const source = [
    "import { realpathSync } from 'node:fs';",
    "import { fileURLToPath } from 'node:url';",
    "const entry = await import('@pagaqr/mongodb');",
    "console.log(JSON.stringify({ names: Object.keys(entry).sort(),",
    "  path: realpathSync(fileURLToPath(import.meta.resolve('@pagaqr/mongodb'))) }));",
  ].join("\n");
  const loaded = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: directory(),
    encoding: "utf8",
    windowsHide: true,
  });
  expect(loaded.status, loaded.stderr).toBe(0);
  const { names, path } = JSON.parse(loaded.stdout) as { names: string[]; path: string };
  expect(names).toEqual(["checkDeployment", "createMongoPersistence", "grantApplicationAccount", "migrate"]);
  const installed = realpathSync(join(directory(), "node_modules", "@pagaqr", "mongodb")) + sep;
  expect(path.startsWith(installed)).toBe(true);
  expect(path.endsWith(join("dist", "index.js"))).toBe(true);
});

test("type-checks a consumer against the installed declarations", () => {
  writeFileSync(
    join(directory(), "store.ts"),
    [
      'import { checkDeployment, createMongoPersistence, grantApplicationAccount, migrate } from "@pagaqr/mongodb";',
      'import type { Db } from "mongodb";',
      'import type { PersistencePort } from "pagaqr";',
      "export async function prepare(owner: Db, app: Db): Promise<PersistencePort> {",
      "  await checkDeployment(app);",
      "  await migrate(owner);",
      '  await grantApplicationAccount(owner, "pagaqr_app");',
      "  return createMongoPersistence(app);",
      "}",
      "// The declarations are real types, not an implicit any: a wrong database is a compile error.",
      "// @ts-expect-error",
      'createMongoPersistence("not a database");',
    ].join("\n"),
  );
  writeFileSync(
    join(directory(), "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        module: "nodenext",
        moduleResolution: "nodenext",
        target: "es2023",
        types: [],
        skipLibCheck: true,
      },
      files: ["store.ts"],
    }),
  );
  const compiled = spawnSync(process.execPath, [TSC, "-p", "tsconfig.json"], {
    cwd: directory(),
    encoding: "utf8",
    windowsHide: true,
  });
  expect(compiled.stdout + compiled.stderr).toBe("");
  expect(compiled.status).toBe(0);
});
