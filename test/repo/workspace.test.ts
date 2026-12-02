import { existsSync, readdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");

const PUBLISHABLE = [
  "pagaqr",
  "@pagaqr/postgres",
  "@pagaqr/mysql",
  "@pagaqr/mongodb",
  "@pagaqr/dynamodb",
  "@pagaqr/express",
  "@pagaqr/checkout-react",
  "@pagaqr/check",
  "@pagaqr/mcp",
] as const;

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(ROOT, path), "utf8")) as Record<string, unknown>;
}

function workspacePackages(): Array<{ dir: string; manifest: Record<string, unknown> }> {
  const found: Array<{ dir: string; manifest: Record<string, unknown> }> = [];
  for (const group of ["packages", "apps", "tools"]) {
    const groupDir = join(ROOT, group);
    if (!existsSync(groupDir)) continue;
    for (const name of readdirSync(groupDir)) {
      const manifestPath = join(group, name, "package.json");
      if (existsSync(join(ROOT, manifestPath))) {
        found.push({ dir: join(group, name), manifest: readJson(manifestPath) });
      }
    }
  }
  return found;
}

describe("workspace", () => {
  test("the whole workspace satisfies the foundation contract", () => {
    expect(readJson("package.json")["packageManager"]).toBe("pnpm@12.25.1");

    execFileSync(process.execPath, [join(ROOT, "tools", "check-catalog.mjs")], { stdio: "pipe" });

    const packages = workspacePackages();
    const names = packages.map((p) => p.manifest["name"]);
    for (const name of PUBLISHABLE) expect(names).toContain(name);
    expect(names).toContain("@pagaqr/demo");

    for (const { manifest } of packages) {
      if (manifest["private"] === true) continue;
      expect((manifest["engines"] as Record<string, string>)["node"]).toBe(">=24");
    }

    const readmeDirs = [
      ...packages.map((p) => p.dir),
      join("tools", "arch-mutants"),
      join("tools", "tarball-smoke"),
      join("tools", "pey-capture"),
      "test",
    ];
    const missing = readmeDirs.filter((d) => !existsSync(join(ROOT, d, "README.md")));
    expect(missing).toEqual([]);

    const check = packages.find((p) => p.manifest["name"] === "@pagaqr/check");
    const exportsMap = (check?.manifest["exports"] ?? {}) as Record<string, unknown>;
    expect(Object.keys(exportsMap)).toEqual(
      expect.arrayContaining(["./contracts/persistence", "./pey-mock", "./cli"]),
    );
  });
});
