import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { describe, expect, test } from "vitest";
import config from "../../vitest.config.js";
import { PROFILES, workersFor } from "../setup/execution-profiles.js";
import { PROJECT_BATTERIES, vitestProjects } from "../setup/vitest-projects.js";

const CORE_COUNTS = [1, 2, 3, 4, 8, 32];

const settings = (env: Record<string, string>, cpus: number) =>
  vitestProjects(env, cpus).map((project) => ({
    name: typeof project.test?.name === "object" ? project.test.name.label : (project.test?.name ?? ""),
    maxWorkers: project.test?.maxWorkers,
    groupOrder: project.test?.sequence?.groupOrder ?? 0,
    typecheckOnly: project.test?.typecheck?.only === true,
  }));

describe("Vitest projects", () => {
  // Vitest refuses a configuration where two projects with different maxWorkers share a
  // sequence group (it only sets aside single-worker projects of group 0). The CI runs the
  // eficiente profile on a multi-core runner, where the batteries get different workers.
  // Breaks with: two projects sharing a groupOrder (pagaqr-unit with the same one as repo).
  test("no two projects with different workers share a sequence group", () => {
    for (const profile of PROFILES) {
      for (const cpus of CORE_COUNTS) {
        const groups = new Map<number, Set<unknown>>();
        for (const p of settings({ TEST_PROFILE: profile }, cpus)) {
          if (p.typecheckOnly) continue;
          if (p.groupOrder === 0 && p.maxWorkers === 1) continue;
          groups.set(p.groupOrder, (groups.get(p.groupOrder) ?? new Set()).add(p.maxWorkers));
        }
        for (const [order, workers] of groups) {
          expect(workers.size, `${profile}, ${cpus} cores, group ${order}`).toBe(1);
        }
      }
    }
  });

  // Breaks with: a fixed maxWorkers that ignores the profile (maxWorkers: 1 in repo).
  test("each project receives the workers of its battery for the active profile", () => {
    for (const profile of PROFILES) {
      for (const cpus of CORE_COUNTS) {
        const env = { TEST_PROFILE: profile };
        for (const p of settings(env, cpus)) {
          const battery = PROJECT_BATTERIES[p.name];
          expect(battery, p.name).toBeDefined();
          if (battery === undefined) continue;
          expect(p.maxWorkers, `${p.name}, ${profile}, ${cpus} cores`).toBe(workersFor(battery, env, cpus));
        }
      }
    }
  });

  // Breaks with: a project written inline in vitest.config.ts instead of in vitestProjects.
  test("the Vitest config uses exactly the projects built from the profile", () => {
    expect(config.test?.projects).toEqual(vitestProjects(process.env, availableParallelism()));
  });
});

test("documents exactly the configured Vitest projects", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const index = /## Dónde viven\n([\s\S]*?)(?=\n## )/.exec(readme)?.[1] ?? "";
  const documented = [...index.matchAll(/^\| [^|]+ \| `([a-z0-9-]+)` \|/gm)].map(([, name]) => name);
  const configured = settings({}, 2).map(({ name }) => name);
  expect(documented.sort()).toEqual(configured.sort());
});
