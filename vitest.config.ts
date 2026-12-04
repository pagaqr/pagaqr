import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";
import { runnerOverride } from "./test/setup/execution-profiles.js";
import { vitestProjects } from "./test/setup/vitest-projects.js";

const cpus = availableParallelism();
const capped = runnerOverride(process.env, cpus);
if (capped !== undefined) process.env["VITEST_MAX_WORKERS"] = capped;

// One project per package and battery: `--project` runs only what the work touched, and the
// whole suite runs in one invocation. The list and its workers per profile live in
// test/setup/vitest-projects.ts.
export default defineConfig({
  test: {
    projects: vitestProjects(process.env, cpus),
    coverage: {
      provider: "v8",
      include: ["apps/*/src/**/*.{ts,tsx}", "packages/*/src/**/*.{ts,tsx}", "tools/*/src/**/*.{ts,tsx}"],
      exclude: ["**/*.d.ts"],
      reporter: ["json-summary", "text-summary"],
    },
  },
});
