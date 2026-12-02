import type { TestProjectInlineConfiguration } from "vitest/config";
import { type Battery, workersFor } from "./execution-profiles.js";

type Env = Record<string, string | undefined>;

/** The battery whose worker count each Vitest project takes from the active profile. */
export const PROJECT_BATTERIES: Readonly<Record<string, Battery>> = {
  repo: "repo",
  "pagaqr-unit": "unit",
  "pagaqr-tipos": "types",
  "pagaqr-integracion": "integration",
  "arch-mutants": "arch",
};

/**
 * One Vitest project per package and battery, with the workers of the active profile.
 *
 * Each project gets its own sequence group, derived from its position: Vitest refuses two
 * projects with different maxWorkers in the same group, and the profiles give the batteries
 * different workers. Separate groups also keep the architecture mutants, the build and the
 * other batteries from running at the same time.
 */
export function vitestProjects(env: Env, cpus: number): TestProjectInlineConfiguration[] {
  const workers = (battery: Battery) => workersFor(battery, env, cpus);
  const projects: TestProjectInlineConfiguration[] = [
    {
      test: {
        name: "repo",
        maxWorkers: workers("repo"),
        include: ["test/repo/**/*.test.ts"],
      },
    },
    {
      test: {
        name: "pagaqr-unit",
        maxWorkers: workers("unit"),
        include: ["packages/pagaqr/test/unit/**/*.test.ts"],
      },
    },
    {
      test: {
        name: "pagaqr-tipos",
        maxWorkers: workers("types"),
        include: ["packages/pagaqr/test/types/**/*.test-d.ts"],
        typecheck: {
          enabled: true,
          only: true,
          include: ["packages/pagaqr/test/types/**/*.test-d.ts"],
          tsconfig: "packages/pagaqr/tsconfig.json",
        },
      },
    },
    {
      test: {
        name: "pagaqr-integracion",
        maxWorkers: workers("integration"),
        include: ["packages/pagaqr/test/integration/**/*.test.ts"],
        testTimeout: 120_000,
      },
    },
    {
      test: {
        name: "arch-mutants",
        maxWorkers: workers("arch"),
        include: ["tools/arch-mutants/test/**/*.test.ts"],
        testTimeout: 120_000,
        fileParallelism: false,
      },
    },
  ];
  return projects.map((project, index) => ({
    ...project,
    test: { ...project.test, sequence: { groupOrder: index + 1 } },
  }));
}
