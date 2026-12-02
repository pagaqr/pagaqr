// Activates the repository's hooks (.githooks/) on `pnpm install`, so the pre-commit secret scan
// does not depend on someone remembering to turn it on. Outside a git checkout (a Docker build, an
// extracted tarball) there is nothing to configure, and the install goes on.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? process.cwd();
const inside = spawnSync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: root, encoding: "utf8" });
if (inside.status === 0 && inside.stdout.trim() === "true" && existsSync(join(root, ".githooks"))) {
  const set = spawnSync("git", ["config", "--local", "core.hooksPath", ".githooks"], { cwd: root });
  if (set.status !== 0) {
    console.warn("pagaqr: could not activate .githooks; run `git config --local core.hooksPath .githooks`");
  }
}
