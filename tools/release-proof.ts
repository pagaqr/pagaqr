import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY = "https://github.com/pagaqr/pagaqr";
const REGISTRY = "https://registry.npmjs.org";
const PREDICATE = "https://slsa.dev/provenance/v1";

export interface ReleaseFacts {
  name: string;
  version: string;
  sha: string;
  sha256: string;
  integrity: string;
}

interface Bundle {
  predicateType?: string;
  bundle?: { dsseEnvelope?: { payload?: string } };
  dsseEnvelope?: { payload?: string };
}

interface VerifiedProvenance {
  predicateType?: string;
  subject?: { name?: string; digest?: { sha512?: string } }[];
  predicate?: {
    buildDefinition?: {
      externalParameters?: { workflow?: { repository?: string; ref?: string; path?: string } };
      resolvedDependencies?: { uri?: string; digest?: { gitCommit?: string } }[];
    };
    runDetails?: { builder?: { id?: string }; metadata?: { invocationId?: string } };
  };
}

export function releaseIdentity(facts: ReleaseFacts, name: string, version: string, sha: string): void {
  if (
    !/^(?:pagaqr|@pagaqr\/[a-z0-9-]+)$/.test(name) ||
    !/^0\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/.test(version) ||
    version.split("-")[0] === "0.0.0" ||
    !/^[a-f0-9]{40}$/.test(sha) ||
    facts.name !== name ||
    facts.version !== version ||
    facts.sha !== sha
  ) {
    throw new Error("The prepared release has a different identity or source commit");
  }
}

export function verifyRegistryIntegrity(
  facts: ReleaseFacts,
  metadata: {
    name?: string;
    version?: string;
    dist?: { integrity?: string; attestations?: { provenance?: { predicateType?: string } } };
  },
): void {
  if (
    metadata.name !== facts.name ||
    metadata.version !== facts.version ||
    metadata.dist?.integrity !== facts.integrity ||
    metadata.dist?.attestations?.provenance?.predicateType !== PREDICATE
  ) {
    throw new Error("The published package lacks matching integrity and provenance");
  }
}

export function verifyPublishedProvenance(
  facts: ReleaseFacts,
  run: string,
  audit: {
    verified?: { name: string; version: string; registry: string; attestationBundles?: Bundle[] }[];
  },
) {
  if (!/^\d+$/.test(run)) throw new Error("Invalid release workflow run");
  const entry = audit.verified?.find(
    ({ name, version, registry }) =>
      name === facts.name && version === facts.version && new URL(registry).href === REGISTRY + "/",
  );
  const bundle = entry?.attestationBundles?.find(({ predicateType }) => predicateType === PREDICATE);
  const payload = (bundle?.bundle ?? bundle)?.dsseEnvelope?.payload;
  if (!bundle || !payload) throw new Error("Missing verified npm provenance");
  const statement = JSON.parse(Buffer.from(payload, "base64").toString("utf8")) as VerifiedProvenance;
  const hash = Buffer.from(facts.integrity.slice("sha512-".length), "base64").toString("hex");
  const build = statement.predicate?.buildDefinition;
  const workflow = build?.externalParameters?.workflow;
  const details = statement.predicate?.runDetails;
  const invocation = details?.metadata?.invocationId ?? "";
  const subject = statement.subject?.some((entity) => entity.digest?.sha512 === hash);
  const source = build?.resolvedDependencies?.some(
    ({ uri, digest }) => uri === "git+" + REPOSITORY + "@refs/heads/main" && digest?.gitCommit === facts.sha,
  );
  if (
    statement.predicateType !== PREDICATE ||
    !subject ||
    !source ||
    workflow?.repository !== REPOSITORY ||
    workflow.path !== ".github/workflows/release.yml" ||
    workflow.ref !== "refs/heads/main" ||
    details?.builder?.id !== "https://github.com/actions/runner/github-hosted" ||
    !invocation.startsWith(REPOSITORY + "/actions/runs/" + run + "/attempts/")
  ) {
    throw new Error("Verified provenance does not describe the prepared release");
  }
  return bundle;
}

export function verifyArchivedGates(records: unknown, sha: string): void {
  const required = new Map([
    ["ci.yml", "pagaqr-ci-required"],
    ["codeql.yml", "pagaqr-codeql"],
  ]);
  if (
    !Array.isArray(records) ||
    records.length !== required.size ||
    !records.every((value: unknown) => {
      if (!value || typeof value !== "object") return false;
      const record = value as Record<string, unknown>;
      const workflow = record.workflow;
      if (typeof workflow !== "string" || !required.has(workflow)) return false;
      const matches =
        record.head_sha === sha &&
        record.name === required.get(workflow) &&
        record.conclusion === "success" &&
        Number.isSafeInteger(record.runId) &&
        typeof record.runId === "number" &&
        record.runId > 0 &&
        typeof record.details_url === "string" &&
        new RegExp(
          "^" +
            REPOSITORY.replaceAll(".", "\\.") +
            "/actions/runs/" +
            String(record.runId) +
            "(?:/job/[0-9]+)?$",
        ).test(record.details_url);
      if (matches) required.delete(workflow);
      return matches;
    })
  ) {
    throw new Error("Release gate archive does not match the source revision");
  }
}

function confirmRegistry(path: string): void {
  const facts = JSON.parse(readFileSync(join(path, "release.json"), "utf8")) as ReleaseFacts;
  releaseIdentity(
    facts,
    process.env["PACKAGE"] ?? "",
    process.env["VERSION"] ?? "",
    process.env["SOURCE_SHA"] ?? "",
  );
  verifyArchivedGates(JSON.parse(readFileSync(join(path, "gate.json"), "utf8")) as unknown, facts.sha);
  const checks = JSON.parse(readFileSync(join(path, "pagaqr-check-controls.json"), "utf8")) as {
    command: string;
    sourceRevision: string;
    controls: { id: string; status: string; executedTests: number }[];
  }[];
  for (const [kind, status] of [
    ["verify", "passed"],
    ["mutate", "detected"],
  ] as const) {
    const report = checks.find((value) => value.command === kind && value.sourceRevision === facts.sha);
    if (
      !report ||
      report.controls.length !== 4 ||
      new Set(report.controls.map(({ id }) => id)).size !== 4 ||
      report.controls.some((control) => control.status !== status || control.executedTests !== 1)
    ) {
      throw new Error("The Check report does not describe a complete run for this release SHA");
    }
  }
  const archive = readFileSync(join(path, "package.tgz"));
  if (
    createHash("sha256").update(archive).digest("hex") !== facts.sha256 ||
    "sha512-" + createHash("sha512").update(archive).digest("base64") !== facts.integrity
  ) {
    throw new Error("The staged archive does not match its recorded digests");
  }
  const id = facts.name + "@" + facts.version;
  const metadata = execFileSync("npm", ["view", id, "--json", "--registry", REGISTRY], {
    encoding: "utf8",
    timeout: 30_000,
  });
  verifyRegistryIntegrity(facts, JSON.parse(metadata) as Parameters<typeof verifyRegistryIntegrity>[1]);
  using scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-published-"));
  writeFileSync(
    join(scratch.path, "package.json"),
    JSON.stringify({
      private: true,
      dependencies: { [facts.name]: facts.version },
    }),
  );
  const options = { cwd: scratch.path, encoding: "utf8" as const, timeout: 180_000 };
  execFileSync(
    "npm",
    ["install", "--ignore-scripts", "--no-fund", "--no-audit", "--registry", REGISTRY],
    options,
  );
  const audit = execFileSync(
    "npm",
    ["audit", "signatures", "--json", "--include-attestations", "--registry", REGISTRY],
    options,
  );
  const verified = verifyPublishedProvenance(
    facts,
    process.env["SOURCE_RUN"] ?? "",
    JSON.parse(audit) as Parameters<typeof verifyPublishedProvenance>[2],
  );
  writeFileSync(join(path, "provenance.json"), JSON.stringify(verified, null, 2) + "\n");
  console.info("Registry integrity and provenance match " + id);
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const path = process.argv[2];
  if (!path) throw new Error("Missing release artifact directory");
  confirmRegistry(path);
}
