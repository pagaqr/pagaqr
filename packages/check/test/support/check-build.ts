import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

export function buildCheck(): string {
  const packageDir = fileURLToPath(new URL("../..", import.meta.url));
  const require = createRequire(import.meta.url);
  const compiled = spawnSync(
    process.execPath,
    [require.resolve("typescript/bin/tsc"), "-b", "tsconfig.build.json"],
    { cwd: packageDir, encoding: "utf8" },
  );
  if (compiled.status !== 0) {
    throw new Error(compiled.error?.message ?? compiled.stdout + compiled.stderr);
  }
  return packageDir;
}
