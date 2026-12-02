import { execFileSync, execSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempDisposableSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

interface Manifest {
  name: string;
  private?: boolean;
  scripts?: { build?: string };
}

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
const normalized = (path: string) => path.replaceAll("\\", "/");

function build(directory: string, manifest: Manifest, scratch: string): void {
  if (manifest.scripts?.build) {
    execSync("pnpm run build", { cwd: directory, windowsHide: true, stdio: "pipe" });
    return;
  }
  const source = join(directory, "src");
  if (
    !existsSync(source) ||
    !readdirSync(source, { recursive: true, withFileTypes: true }).some(
      (entry) => entry.isFile() && /\.[cm]?tsx?$/.test(entry.name),
    )
  )
    return;
  const config = join(scratch, "tsconfig.json");
  writeFileSync(
    config,
    JSON.stringify({
      extends: join(ROOT, "tsconfig.base.json"),
      compilerOptions: {
        noEmit: false,
        declaration: true,
        rootDir: source,
        outDir: join(directory, "dist"),
        types: ["node"],
        typeRoots: [join(ROOT, "node_modules", "@types")],
      },
      include: [normalized(source) + "/**/*"],
    }),
  );
  const compiled = spawnSync(process.execPath, [tsc, "-p", config], { cwd: directory, encoding: "utf8" });
  if (compiled.status !== 0)
    throw new Error("Build failed for " + manifest.name + "\n" + compiled.stdout + compiled.stderr);
}

export function inspectPublicArchives(): { name: string; files: number; contamination: string[] }[] {
  const packages = ["packages", "apps", "tools"]
    .flatMap((group) => {
      const parent = join(ROOT, group);
      return readdirSync(parent, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && existsSync(join(parent, entry.name, "package.json")))
        .map(({ name }) => {
          const directory = join(parent, name);
          return {
            directory,
            manifest: JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as Manifest,
          };
        });
    })
    .filter(({ manifest }) => !manifest.private)
    .sort((a, b) => Number(b.manifest.name === "pagaqr") - Number(a.manifest.name === "pagaqr"));

  return packages.map(({ directory, manifest }) => {
    const scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-public-"));
    try {
      build(directory, manifest, scratch.path);
      const output = execSync("npm pack --ignore-scripts --json", {
        cwd: directory,
        windowsHide: true,
        encoding: "utf8",
        env: { ...process.env, npm_config_pack_destination: scratch.path },
      });
      const [archive] = JSON.parse(output) as { filename: string }[];
      if (!archive || basename(archive.filename) !== archive.filename)
        throw new Error("Missing public tarball");
      execFileSync("tar", ["-xf", archive.filename], {
        cwd: scratch.path,
        stdio: "pipe",
      });
      const unpacked = join(scratch.path, "package");
      const files = readdirSync(unpacked, { recursive: true, withFileTypes: true }).filter((entry) =>
        entry.isFile(),
      );
      const contamination = files.flatMap((entry) => {
        const path = join(entry.parentPath, entry.name);
        const name = normalized(relative(unpacked, path));
        const signature = /capture_|pey-capture/i;
        if (signature.test(name)) return [name + " (path)"];
        return signature.test(readFileSync(path).toString("latin1")) ? [name + " (content)"] : [];
      });
      return { name: manifest.name, files: files.length, contamination };
    } finally {
      scratch.remove();
    }
  });
}
