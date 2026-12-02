import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";

const ROOT = join(import.meta.dirname, "..", "..");
const WORKFLOWS = join(ROOT, ".github", "workflows");

interface Step {
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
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
      steps.some((s) => s.uses === "actions/checkout@v7.0.1" && s.with?.["persist-credentials"] === false),
      id,
    ).toBe(true);
    if (id === "secret-scan") continue;
    const setupNode = steps.find((s) => s.uses?.startsWith("actions/setup-node@"));
    if (id === "contract") expect(setupNode?.with?.["node-version"], id).toBe("${{ matrix.node }}");
    else expect(setupNode?.with?.["node-version-file"], id).toBe(".node-version");
    expect(
      steps.some((s) => s.uses === "pnpm/action-setup@v6.1.1"),
      id,
    ).toBe(true);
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
  for (const step of ["pnpm lint", "pnpm typecheck", "pnpm lint:arch", "pnpm check:catalog", "pnpm test"]) {
    expect(verify, step).toContain(step);
  }
});

test("the CI reproduces the local verification", () => {
  expect(Object.keys(ciJobs()).sort()).toEqual([
    "arquitectura",
    "contract",
    "lint",
    "required",
    "secret-scan",
    "test",
    "typecheck",
  ]);
  expect(ciJobs()["test"]?.env?.["TEST_PROFILE"]).toBe("eficiente");
});
