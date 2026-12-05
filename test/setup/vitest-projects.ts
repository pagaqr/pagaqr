import type { TestProjectInlineConfiguration } from "vitest/config";
import { fileURLToPath } from "node:url";
import { type Battery, workersFor } from "./execution-profiles.js";

type Env = Record<string, string | undefined>;

/** The battery whose worker count each Vitest project takes from the active profile. */
export const PROJECT_BATTERIES: Readonly<Record<string, Battery>> = {
  repo: "repo",
  "pagaqr-unit": "unit",
  "pagaqr-tipos": "types",
  "pagaqr-integracion": "integration",
  "arch-mutants": "arch",
  "check-pey-mock": "check-pey-mock",
  "check-pey-contract": "check-pey-contract",
  "check-pey-types": "check-pey-types",
  "check-verification": "check-verification",
  "check-mutants": "check-mutants",
  "pey-capture": "pey-capture",
  "pey-capture-offline": "pey-capture-offline",
  "repo-docker": "repo-docker",
  "repo-ci-tarball": "repo-ci-tarball",
  "postgres-integracion": "postgres",
  "express-integracion": "postgres",
  "mysql-integracion": "mysql",
  "mongodb-integracion": "mongodb",
  "dynamodb-integracion": "dynamodb",
  mcp: "mcp",
  "demo-unit": "unit",
  "demo-tipos": "types",
  "demo-integracion": "integration",
  "demo-postgres": "postgres",
  "checkout-unit": "unit",
  "checkout-tipos": "types",
};

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/**
 * Workspace packages resolve to their sources in tests, so a package can test against another
 * without building it first. Publishing still goes through each package's `exports` and `dist`.
 */
export const WORKSPACE_ALIASES = [
  { find: /^pagaqr$/, replacement: `${ROOT}packages/pagaqr/src/index.ts` },
  { find: /^pagaqr\/(pey|fetch)$/, replacement: `${ROOT}packages/pagaqr/src/adapters/$1/index.ts` },
  { find: /^pagaqr\/app$/, replacement: `${ROOT}packages/pagaqr/src/entry/app.ts` },
  { find: /^@pagaqr\/checkout-react$/, replacement: `${ROOT}packages/checkout-react/src/index.ts` },
  { find: /^@pagaqr\/postgres$/, replacement: `${ROOT}packages/postgres/src/index.ts` },
  { find: /^@pagaqr\/check$/, replacement: `${ROOT}packages/check/src/index.ts` },
  {
    find: /^@pagaqr\/check\/contracts\/persistence$/,
    replacement: `${ROOT}packages/check/src/contracts/persistence/index.ts`,
  },
  { find: /^@pagaqr\/check\/pey-mock$/, replacement: `${ROOT}packages/check/src/pey-mock/index.ts` },
  // Next resolves "server-only" with its react-server condition; outside Next it would always throw.
  { find: /^server-only$/, replacement: `${ROOT}test/setup/server-only.ts` },
];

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
  const deliveryTests = [
    "test/repo/ci-required-gate.test.ts",
    "test/repo/ci-gate-acceptance.test.ts",
    "tools/tarball-smoke/test/integration/package-entrypoints.test.ts",
    "tools/tarball-smoke/test/integration/installed-shop.test.ts",
    "tools/tarball-smoke/test/integration/mysql-package.test.ts",
    "tools/tarball-smoke/test/integration/mongodb-package.test.ts",
    "tools/tarball-smoke/test/integration/dynamodb-package.test.ts",
  ];
  const dockerTests = [
    "test/repo/{compose-isolation,docker-stack-acceptance,docker-production-image,docker-load,docker-demo-health}.test.ts",
  ];
  const projects: TestProjectInlineConfiguration[] = [
    {
      test: {
        name: "repo",
        maxWorkers: workers("repo"),
        include: ["test/repo/**/*.test.ts"],
        exclude: [...dockerTests, ...deliveryTests],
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
  projects.push({
    test: {
      name: "check-pey-mock",
      maxWorkers: workers("check-pey-mock"),
      include: ["packages/check/test/integration/pey-mock-{acceptance,interface,http}.test.ts"],
    },
  });
  projects.push({
    test: {
      name: "check-pey-types",
      maxWorkers: workers("check-pey-types"),
      include: ["packages/check/test/types/pey-mock.test-d.ts"],
      typecheck: {
        enabled: true,
        only: true,
        include: ["packages/check/test/types/pey-mock.test-d.ts"],
        tsconfig: "packages/check/tsconfig.types.json",
      },
    },
  });
  projects.push({
    test: {
      name: "check-pey-contract",
      maxWorkers: workers("check-pey-contract"),
      include: [
        "packages/check/test/contract/**/*.test.ts",
        "packages/check/test/integration/pey-{protocol-acceptance,mock-failures,mock-webhooks}.test.ts",
      ],
    },
  });
  projects.push({
    test: {
      name: "check-verification",
      maxWorkers: workers("check-verification"),
      include: [
        "packages/check/test/integration/{check-acceptance,check-cli,environment-check,execution-profiles,manifest-verification}.test.ts",
      ],
      testTimeout: 30_000,
    },
  });
  projects.push({
    test: {
      name: "check-mutants",
      maxWorkers: workers("check-mutants"),
      include: ["packages/check/test/integration/mutation-{attribution,restoration}.test.ts"],
    },
  });
  projects.push({
    test: {
      name: "postgres-integracion",
      maxWorkers: workers("postgres"),
      include: ["packages/postgres/test/integration/**/*.test.ts"],
      testTimeout: 60_000,
    },
  });
  projects.push({
    test: {
      name: "express-integracion",
      maxWorkers: workers("postgres"),
      include: ["packages/express/test/integration/**/*.test.ts"],
      testTimeout: 60_000,
    },
  });
  projects.push({
    test: {
      name: "mysql-integracion",
      maxWorkers: workers("mysql"),
      include: ["packages/mysql/test/integration/**/*.test.ts"],
      testTimeout: 60_000,
    },
  });
  projects.push({
    test: {
      name: "mongodb-integracion",
      maxWorkers: workers("mongodb"),
      include: ["packages/mongodb/test/integration/**/*.test.ts"],
      testTimeout: 60_000,
    },
  });
  projects.push({
    test: {
      name: "dynamodb-integracion",
      maxWorkers: workers("dynamodb"),
      include: ["packages/dynamodb/test/integration/**/*.test.ts"],
      testTimeout: 60_000,
    },
  });
  projects.push({
    test: {
      name: "pey-capture",
      maxWorkers: workers("pey-capture"),
      include: [
        "tools/pey-capture/test/integration/{receiver-acceptance,capture-receiver,capture-storage}.test.ts",
      ],
      testTimeout: 20_000,
    },
  });
  projects.push({
    test: {
      name: "pey-capture-offline",
      maxWorkers: workers("pey-capture-offline"),
      include: [
        "tools/pey-capture/test/integration/{campaign-acceptance,capture-campaign,redaction}.test.ts",
      ],
      testTimeout: 20_000,
    },
  });
  projects.push({
    test: {
      name: "repo-docker",
      maxWorkers: workers("repo-docker"),
      include: dockerTests,
      globalSetup: ["test/setup/docker-stack.ts"],
      testTimeout: 120_000,
    },
  });
  projects.push({
    test: {
      name: "repo-ci-tarball",
      maxWorkers: workers("repo-ci-tarball"),
      include: deliveryTests,
      testTimeout: 180_000,
    },
  });
  projects.push({
    test: {
      name: "mcp",
      maxWorkers: workers("mcp"),
      include: ["packages/mcp/test/**/*.test.ts"],
      testTimeout: 30_000,
    },
  });
  projects.push({
    test: {
      name: "demo-unit",
      maxWorkers: workers("unit"),
      include: ["apps/demo/test/unit/**/*.test.ts"],
    },
  });
  projects.push({
    test: {
      name: "demo-tipos",
      maxWorkers: workers("types"),
      include: ["apps/demo/test/types/**/*.test-d.ts"],
      typecheck: {
        enabled: true,
        only: true,
        include: ["apps/demo/test/types/**/*.test-d.ts"],
        tsconfig: "apps/demo/tsconfig.json",
      },
    },
  });
  projects.push({
    test: {
      name: "demo-integracion",
      maxWorkers: workers("integration"),
      include: ["apps/demo/test/integration/**/*.test.ts"],
      testTimeout: 120_000,
      fileParallelism: false,
    },
  });
  projects.push({
    test: {
      name: "demo-postgres",
      maxWorkers: workers("postgres"),
      include: ["apps/demo/test/postgres/**/*.test.ts"],
      testTimeout: 60_000,
    },
  });
  projects.push({
    test: {
      name: "checkout-unit",
      maxWorkers: workers("unit"),
      environment: "jsdom",
      include: ["packages/checkout-react/test/unit/**/*.test.{ts,tsx}"],
    },
  });
  projects.push({
    test: {
      name: "checkout-tipos",
      maxWorkers: workers("types"),
      include: ["packages/checkout-react/test/types/**/*.test-d.ts"],
      typecheck: {
        enabled: true,
        only: true,
        include: ["packages/checkout-react/test/types/**/*.test-d.ts"],
        tsconfig: "packages/checkout-react/tsconfig.json",
      },
    },
  });
  return projects.map((project, index) => ({
    ...project,
    resolve: { alias: WORKSPACE_ALIASES },
    test: { ...project.test, sequence: { groupOrder: index + 1 } },
  }));
}
