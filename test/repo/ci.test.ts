import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { parse } from "yaml";

const ROOT = join(import.meta.dirname, "..", "..");
const WORKFLOWS = join(ROOT, ".github", "workflows");

interface Step {
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
}
interface Job {
  name?: string;
  "runs-on"?: string;
  env?: Record<string, string>;
  steps?: Step[];
}

function workflows(): Array<{ file: string; jobs: Record<string, Job> }> {
  if (!existsSync(WORKFLOWS)) return [];
  return readdirSync(WORKFLOWS)
    .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))
    .map((file) => ({
      file,
      jobs: (parse(readFileSync(join(WORKFLOWS, file), "utf8")) as { jobs: Record<string, Job> }).jobs,
    }));
}

function ciTriggers(): Record<string, unknown> {
  const raw = parse(readFileSync(join(WORKFLOWS, "ci.yml"), "utf8")) as { on?: Record<string, unknown> };
  return raw.on ?? {};
}

function ciJobs(): Record<string, Job> {
  const ci = workflows().find((w) => w.file === "ci.yml");
  expect(ci, ".github/workflows/ci.yml exists").toBeDefined();
  return ci?.jobs ?? {};
}

test("the CI runs lint, typecheck, tests and architecture as separate jobs", () => {
  expect(Object.keys(ciJobs()).sort()).toEqual([
    "arquitectura",
    "browser",
    "compose-browser",
    "contract",
    "lint",
    "required",
    "secret-scan",
    "test",
    "typecheck",
  ]);
});

// Breaks with: limiting `push` to some branches (`branches: [main]`), or dropping `pull_request`.
test("the CI runs on every push and on every pull request", () => {
  const on = ciTriggers();
  expect(Object.keys(on)).toEqual(expect.arrayContaining(["push", "pull_request"]));
  const push = (on["push"] ?? {}) as Record<string, unknown>;
  expect(push["branches"]).toBeUndefined();
  expect(push["branches-ignore"]).toBeUndefined();
});

test("CI jobs run on Ubuntu and application jobs pin Node and pnpm", () => {
  for (const [id, job] of Object.entries(ciJobs())) {
    expect(job["runs-on"], id).toBe("ubuntu-latest");
    const steps = job.steps ?? [];
    expect(
      steps.some((s) => s.uses?.startsWith("actions/checkout@") && s.with?.["persist-credentials"] === false),
      id,
    ).toBe(true);
    if (id === "secret-scan") continue;
    const setupNode = steps.find((s) => s.uses?.startsWith("actions/setup-node@"));
    if (id === "contract") expect(setupNode?.with?.["node-version"], id).toBe("${{ matrix.node }}");
    else expect(setupNode?.with?.["node-version-file"], id).toBe(".node-version");
    expect(
      steps.some((s) => s.uses?.startsWith("pnpm/action-setup@")),
      id,
    ).toBe(id !== "required");
  }
});

interface Service {
  image?: string;
  env?: Record<string, string>;
  ports?: string[];
  options?: string;
}

// Breaks with: dropping the postgres service from the test job.
test("runs the persistence batteries against a real Postgres", () => {
  const job = ciJobs()["test"] as Job & { services?: Record<string, Service> };
  const postgres = job.services?.["postgres"];
  expect(postgres?.image).toBe("postgres:19.0");
  expect(postgres?.options ?? "").toMatch(/--health-cmd\s+"[^"]*psql[^"]*SELECT 1/);
  expect(job.env?.["PAGAQR_TEST_DATABASE_URL"] ?? "").toMatch(
    /^postgres:\/\/[^@]+@(localhost|127\.0\.0\.1):\d+\/pagaqr_test$/,
  );
});

test("the CI test job sets the eficiente profile explicitly", () => {
  expect(ciJobs()["test"]?.env?.["TEST_PROFILE"]).toBe("eficiente");
});

test("job names are unique across all workflows", () => {
  const names = workflows().flatMap((w) => Object.entries(w.jobs).map(([id, job]) => job.name ?? id));
  expect(new Set(names).size).toBe(names.length);
});

test("pnpm verify runs the same checks as the CI", () => {
  const scripts = (
    JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> }
  ).scripts;
  const verify = scripts["verify"] ?? "";
  for (const step of [
    "pnpm lint",
    "pnpm format",
    "pnpm lint:md",
    "pnpm typecheck",
    "pnpm lint:arch",
    "pnpm check:catalog",
    "pnpm test",
    "pnpm -C apps/demo e2e",
  ]) {
    expect(verify, step).toContain(step);
  }
});

// Breaks with: dropping the format or Markdown check from the CI lint job, so unformatted code reaches main.
test("the CI checks formatting and Markdown like the local verification", () => {
  const runs = (ciJobs()["lint"]?.steps ?? []).map((step) => step.run);
  expect(runs).toEqual(expect.arrayContaining(["pnpm lint", "pnpm format", "pnpm lint:md"]));
});

test("the CI reproduces the local verification", () => {
  expect(Object.keys(ciJobs()).sort()).toEqual([
    "arquitectura",
    "browser",
    "compose-browser",
    "contract",
    "lint",
    "required",
    "secret-scan",
    "test",
    "typecheck",
  ]);
  expect(ciJobs()["test"]?.env?.["TEST_PROFILE"]).toBe("eficiente");
});

// Breaks with: dropping the image builds or running the Compose journey without its own runner and inventory.
test("runs the Compose journey as its own job, apart from the container smoke", () => {
  const job = ciJobs()["compose-browser"];
  expect(job?.env?.["TEST_PROFILE"]).toBe("eficiente");
  const run = (job?.steps ?? []).map((step) => step.run).filter(Boolean);
  expect(run).toEqual([
    "pnpm install --frozen-lockfile",
    'docker build --target demo-prepare --tag "$PAGAQR_COMPOSE_PREPARE_IMAGE" .',
    'docker build --target demo --tag "$PAGAQR_COMPOSE_DEMO_IMAGE" .',
    'docker build --target mock --tag "$PAGAQR_COMPOSE_PEY_IMAGE" .',
    "pnpm -C apps/demo exec playwright install --with-deps chromium",
    "pnpm -C apps/demo e2e:compose",
    expect.stringContaining("node apps/demo/dev/verificar-despliegue.mjs http://127.0.0.1:3000"),
  ]);
});

test("runs the browser job with a lockfile-keyed Chromium cache and recorded evidence", () => {
  const job = ciJobs()["browser"];
  expect(job?.env?.["TEST_PROFILE"]).toBe("eficiente");
  const steps = job?.steps ?? [];
  expect(steps.find((step) => step.uses?.startsWith("actions/checkout@"))?.with?.["ref"]).toBe(
    "${{ github.sha }}",
  );
  const run = steps.map((step) => step.run);
  expect(run.filter(Boolean)).toEqual([
    "pnpm install --frozen-lockfile",
    "pnpm -C apps/demo exec playwright install --with-deps chromium",
    "pnpm -C apps/demo e2e",
    "node tools/ci-required.ts emit-browser",
  ]);
  const cache = steps.find((step) => step.uses?.startsWith("actions/cache@"));
  const browserPath = "${{ runner.temp }}/pagaqr-playwright";
  expect(cache?.with?.["path"]).toBe(browserPath);
  expect(cache?.with?.["key"]).toContain("hashFiles('pnpm-lock.yaml')");
  expect(Object.values(job?.env ?? {}).join(" ")).not.toContain("runner.temp");
  const install = steps.find((step) => step.run?.includes("playwright install"));
  const smoke = steps.find((step) => step.run === "pnpm -C apps/demo e2e");
  const emit = steps.find((step) => step.run === "node tools/ci-required.ts emit-browser");
  expect(install?.env?.["PLAYWRIGHT_BROWSERS_PATH"]).toBe(browserPath);
  expect(smoke?.env?.["PLAYWRIGHT_BROWSERS_PATH"]).toBe(browserPath);
  const evidencePath = "${{ runner.temp }}/pagaqr-ci-browser.json";
  expect(smoke?.env?.["PAGAQR_CI_E2E_EVIDENCE_FILE"]).toBe(evidencePath);
  expect(emit?.env?.["PAGAQR_CI_E2E_EVIDENCE_FILE"]).toBe(evidencePath);
});

test("starts the built demo in Chromium without reusing a listening server", async () => {
  vi.stubEnv("PAGAQR_E2E_RUN", "a".repeat(36));
  vi.stubEnv("DATABASE_URL", "postgres://pagaqr:fixture@127.0.0.1:55432/pagaqr_test_fixture");
  vi.stubEnv("TEST_PROFILE", undefined);
  vi.stubEnv("VITEST_MAX_WORKERS", undefined);
  try {
    const { default: config } = await import("../../apps/demo/playwright.config.js");
    const { productionCommand } = await import("../../apps/demo/e2e/support/production.js");
    const launch = productionCommand(49152);
    expect(launch.file).toBe(process.execPath);
    expect(launch.args[0]?.replaceAll("\\", "/")).toMatch(/\/next\/dist\/bin\/next$/);
    expect(launch.args.slice(1)).toEqual(["start", "--hostname", "127.0.0.1", "--port", "49152"]);
    expect(config.forbidOnly).toBe(true);
    expect(config.projects).toEqual([{ name: "chromium", use: { browserName: "chromium" } }]);
    expect(config.workers).toBe(1);
    const demo = JSON.parse(readFileSync(join(ROOT, "apps/demo/package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(demo.scripts["build"]?.split("&&").at(-1)?.trim()).toBe("next build");
  } finally {
    vi.unstubAllEnvs();
  }
});

test("does not count skipped browser cases as passed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pagaqr-browser-evidence-"));
  const file = join(dir, "evidence.json");
  vi.stubEnv("PAGAQR_E2E_RESULT_FILE", file);
  try {
    const { default: CiReporter } = await import("../../apps/demo/e2e/support/ci-reporter.js");
    const reporter = new CiReporter();
    reporter.onBegin(
      { workers: 1, projects: [{ name: "chromium" }] } as Parameters<typeof reporter.onBegin>[0],
      {
        allTests: () => [
          {
            title: "first",
            location: { file: join(ROOT, "apps/demo/e2e/one.spec.ts") },
            results: [{ status: "passed" }],
          },
          {
            title: "second",
            location: { file: join(ROOT, "apps/demo/e2e/one.spec.ts") },
            results: [{ status: "skipped" }],
          },
        ],
      } as Parameters<typeof reporter.onBegin>[1],
    );
    reporter.onEnd({ status: "passed", startTime: new Date(), duration: 0 });
    expect(JSON.parse(readFileSync(file, "utf8"))).toMatchObject({
      cases: ["one.spec.ts > first", "one.spec.ts > second"],
      count: 2,
      passed: 1,
    });
  } finally {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true });
  }
});
