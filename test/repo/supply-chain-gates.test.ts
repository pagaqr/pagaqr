import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse, parseAllDocuments } from "yaml";

const WORKFLOWS = join(import.meta.dirname, "..", "..", ".github", "workflows");
const AUDIT = "pnpm audit --audit-level=high";

interface Step {
  run?: string;
  uses?: string;
  if?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
  "continue-on-error"?: boolean;
}

interface Workflow {
  on: Record<string, unknown>;
  jobs: Record<string, { steps?: Step[]; needs?: string[]; permissions?: Record<string, string> }>;
}

function readWorkflow(file: string): Workflow {
  return parse(readFileSync(join(WORKFLOWS, file), "utf8")) as Workflow;
}

test("pins every external action in the repository workflows", () => {
  const actions = readdirSync(WORKFLOWS)
    .filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"))
    .flatMap((name) =>
      Object.values(readWorkflow(name).jobs).flatMap((job) =>
        (job.steps ?? []).flatMap(({ uses }) => (uses && !uses.startsWith("./") ? [{ name, uses }] : [])),
      ),
    );
  expect(actions.length).toBeGreaterThan(0);
  for (const { name, uses } of actions) expect(uses, name + ": " + uses).toMatch(/@[a-f0-9]{40}$/);
});

test("audits both runtime and development dependencies before integration and publication", () => {
  const ci = readWorkflow("ci.yml");
  const release = readWorkflow("release.yml");
  expect(ci.jobs["required"]?.needs).toContain("lint");
  for (const steps of [ci.jobs["lint"]?.steps ?? [], release.jobs["prepare"]?.steps ?? []]) {
    const install = steps.findIndex(({ run }) => run?.startsWith("pnpm install --frozen-lockfile"));
    const audit = steps.findIndex(({ run }) => run === AUDIT);
    expect(install).toBeGreaterThanOrEqual(0);
    expect(audit).toBeGreaterThan(install);
    expect(steps[audit]?.if).toBeUndefined();
    expect(steps[audit]?.["continue-on-error"]).not.toBe(true);
  }
  expect(
    release.jobs["prepare"]?.steps?.findIndex(({ run }) => run?.includes("tools/public-pack.ts")),
  ).toBeGreaterThan(release.jobs["prepare"]?.steps?.findIndex(({ run }) => run === AUDIT) ?? -1);
});

test("makes the required lint job verify the DCO across the pull request range", () => {
  const workflow = readWorkflow("ci.yml");
  expect(workflow.jobs["required"]?.needs).toContain("lint");
  const steps = workflow.jobs["lint"]?.steps ?? [];
  expect(steps.find(({ uses }) => uses?.startsWith("actions/checkout@"))?.with).toMatchObject({
    "fetch-depth": 0,
    "persist-credentials": false,
  });
  const gate = steps.find(({ run }) => run?.includes("tools/check-dco.ts"));
  expect(gate).toMatchObject({
    if: "${{ github.event_name == 'pull_request' }}",
    env: {
      DCO_BASE: "${{ github.event.pull_request.base.sha }}",
      DCO_HEAD: "${{ github.event.pull_request.head.sha }}",
    },
  });
  expect(gate?.["continue-on-error"]).not.toBe(true);
});

test("runs CodeQL for main and pull requests and gates the same release SHA", () => {
  expect(readdirSync(WORKFLOWS)).toContain("codeql.yml");
  const workflow = readWorkflow("codeql.yml");
  expect(workflow.on).toMatchObject({ push: { branches: ["main"] }, pull_request: { branches: ["main"] } });
  const analysis = workflow.jobs["analyze"];
  expect(analysis?.permissions).toEqual({ actions: "read", contents: "read", "security-events": "write" });
  const steps = analysis?.steps ?? [];
  const init = steps.find(({ uses }) => uses?.startsWith("github/codeql-action/init@"));
  expect(init?.with).toMatchObject({ languages: "javascript-typescript", "build-mode": "none" });
  const analyze = steps.findIndex(({ uses }) => uses?.startsWith("github/codeql-action/analyze@"));
  const policy = steps.findIndex(({ run }) => run?.includes("tools/check-sarif.ts"));
  expect(analyze).toBeGreaterThanOrEqual(0);
  expect(steps[analyze]?.with?.["output"]).toBe("${{ runner.temp }}/pagaqr-codeql");
  expect(policy).toBeGreaterThan(analyze);
  expect(steps[policy]?.if).toBeUndefined();
  expect(steps[policy]?.["continue-on-error"]).not.toBe(true);
  const release = readWorkflow("release.yml").jobs["prepare"]?.steps ?? [];
  const check = release.findIndex(({ run }) => run?.includes("node tools/release-gate.ts"));
  const pack = release.findIndex(({ run }) => run?.includes("tools/public-pack.ts"));
  expect(check).toBeGreaterThanOrEqual(0);
  expect(check).toBeLessThan(pack);
});

test("publishes measured branches before emitting test evidence", () => {
  const steps = readWorkflow("ci.yml").jobs["test"]?.steps ?? [];
  const tests = steps.findIndex(({ run }) => run?.startsWith("pnpm test "));
  const coverage = steps.findIndex(({ run }) => run?.includes("tools/branch-coverage.ts"));
  const evidence = steps.findIndex(({ run }) => run === "node tools/ci-required.ts emit");
  expect(steps[tests]?.run).toContain("--coverage");
  expect(coverage).toBeGreaterThan(tests);
  expect(coverage).toBeLessThan(evidence);
  expect(steps[coverage]?.["continue-on-error"]).not.toBe(true);
});

test("verifies the platform pnpm tarball before writing the executable", () => {
  const root = join(import.meta.dirname, "..", "..");
  const script = readFileSync(join(root, "tools", "bootstrap-pnpm.sh"), "utf8");
  const code = readFileSync(join(root, "Dockerfile"), "utf8");
  const docs = parseAllDocuments(readFileSync(join(root, "pnpm-lock.yaml"), "utf8"));
  const bootstrap = docs[0]?.toJSON() as { packages: Record<string, { resolution: { integrity: string } }> };
  const version = /^version=([0-9.]+)$/m.exec(script)?.[1];
  expect(version).toBeTruthy();
  for (const arch of ["x64", "arm64", "ppc64", "s390x"]) {
    const integrity = bootstrap.packages["@pnpm/exe.linux-" + arch + "@" + version]?.resolution.integrity;
    expect(integrity).toMatch(/^sha512-/);
    const hash = Buffer.from(integrity?.slice("sha512-".length) ?? "", "base64").toString("hex");
    expect(script).toContain(arch + ") sha=" + hash);
  }
  const verify = script.indexOf("sha512sum --check --strict");
  expect(verify).toBeGreaterThan(script.indexOf("npm pack "));
  expect(verify).toBeLessThan(script.indexOf("tar -xOf "));
  expect(code.indexOf("sh /usr/local/bin/bootstrap-pnpm")).toBeGreaterThanOrEqual(0);
  expect(code.indexOf("sh /usr/local/bin/bootstrap-pnpm")).toBeLessThan(
    code.indexOf("pnpm install --frozen-lockfile"),
  );
});

test("releases an approved artifact only after matching public npm provenance", () => {
  const release = readWorkflow("release.yml");
  const job = release.jobs["finalize"];
  expect(job?.permissions).toEqual({ actions: "read", contents: "write" });
  const steps = job?.steps ?? [];
  const download = steps.findIndex(({ uses }) => uses?.startsWith("actions/download-artifact@"));
  const attest = steps.findIndex(({ run }) => run?.includes("tools/release-proof.ts"));
  const publish = steps.findIndex(({ run }) => run?.includes("gh release create"));
  expect(download).toBeGreaterThanOrEqual(0);
  expect(attest).toBeGreaterThan(download);
  expect(publish).toBeGreaterThan(attest);
  expect(steps[publish]?.run).toContain("--verify-tag");
  expect(steps[publish]?.run).toContain("sbom.cdx.json");
  expect(steps[publish]?.run).not.toContain("--clobber");
});

test("requires all four reference store controls and runs both installed Check commands", () => {
  const store = join(import.meta.dirname, "..", "..", "tools/tarball-smoke/fixtures/store");
  const inventory = JSON.parse(readFileSync(join(store, "pagaqr.inventory.json"), "utf8")) as {
    requiredControls: string[];
  };
  expect([...inventory.requiredControls].sort()).toEqual([
    "authenticated-payment-query",
    "exact-order-cents",
    "parameterized-order-lookup",
    "unique-order-confirmation",
  ]);
  const fixture = parse(readFileSync(join(store, ".github/workflows/pagaqr-check.yml"), "utf8")) as Workflow;
  const commands = fixture.jobs["verify"]?.steps?.map(({ run }) => run);
  expect(commands).toContain("npm exec --offline -- pagaqr-check verify --root . --json");
  expect(commands).toContain("npm exec --offline -- pagaqr-check mutate --root . --json");
});

test("links installed SDK and MCP readmes to the public provenance guide", () => {
  const root = join(WORKFLOWS, "..", "..");
  const guide = "docs/runbooks/publicar-paquetes.md";
  const fragment = "verificar-y-completar-una-versión";
  for (const name of ["pagaqr", "mcp"]) {
    const readme = readFileSync(join(root, "packages", name, "README.md"), "utf8");
    const reference = readme.match(/\[guía de verificación de versiones\]\(([^)]+)\)/)?.[1];
    expect(reference, name).toBe("https://github.com/pagaqr/pagaqr/blob/main/" + guide + "#" + fragment);
  }
  expect(readFileSync(join(root, ...guide.split("/")), "utf8")).toContain(
    "## Verificar y completar una versión",
  );
});

test("looks up the release tag without reading an API error as an existing tag", () => {
  // On a missing ref, `gh api` prints the 404 body to stdout, so a swallowed error looked like a tag.
  const steps = readWorkflow("release.yml").jobs["finalize"]?.steps ?? [];
  const lookup = steps
    .find(({ run }) => run?.includes("gh release create"))
    ?.run?.split("\n")
    .find((line) => line.trimStart().startsWith("existing="));
  expect(lookup).toContain("/git/matching-refs/tags/");
  expect(lookup).toContain("select(.ref == env.TAG_REF)");
  expect(lookup).not.toMatch(/2>\/dev\/null|\|\|\s*true/);
});
