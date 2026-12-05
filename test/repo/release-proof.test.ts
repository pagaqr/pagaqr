import { expect, test } from "vitest";
import {
  releaseIdentity,
  verifyPublishedProvenance,
  verifyRegistryIntegrity,
} from "../../tools/release-proof.js";
import type { ReleaseFacts } from "../../tools/release-proof.js";

test("matches a visible package and verified provenance to its original release run", () => {
  const sha = "a".repeat(40);
  const bytes = Buffer.alloc(64, 1);
  const repo = "https://github.com/pagaqr/pagaqr";
  const predicateType = "https://slsa.dev/provenance/v1";
  const facts: ReleaseFacts = {
    name: "@pagaqr/mcp",
    version: "0.0.2",
    sha,
    sha256: "b".repeat(64),
    integrity: "sha512-" + bytes.toString("base64"),
  };
  const manifest = {
    name: facts.name,
    version: facts.version,
    dist: { integrity: facts.integrity, attestations: { provenance: { predicateType } } },
  };
  expect(() => releaseIdentity(facts, manifest.name, manifest.version, sha)).not.toThrow();
  expect(() => releaseIdentity(facts, manifest.name, manifest.version, "c".repeat(40))).toThrow(
    "different identity",
  );
  expect(() => verifyRegistryIntegrity(facts, manifest)).not.toThrow();
  expect(() =>
    verifyRegistryIntegrity(facts, { ...manifest, dist: { ...manifest.dist, integrity: "wrong" } }),
  ).toThrow("matching integrity and provenance");
  const makeAudit = (source = sha, repository = repo, hash = bytes.toString("hex")) => {
    const body = {
      predicateType,
      subject: [{ digest: { sha512: hash } }],
      predicate: {
        buildDefinition: {
          externalParameters: {
            workflow: { repository, path: ".github/workflows/release.yml", ref: "refs/heads/main" },
          },
          resolvedDependencies: [{ uri: "git+" + repo + "@refs/heads/main", digest: { gitCommit: source } }],
        },
        runDetails: {
          builder: { id: "https://github.com/actions/runner/github-hosted" },
          metadata: { invocationId: repo + "/actions/runs/123/attempts/1" },
        },
      },
    };
    const payload = Buffer.from(JSON.stringify(body)).toString("base64");
    return {
      verified: [
        {
          name: facts.name,
          version: facts.version,
          registry: "https://registry.npmjs.org/",
          attestationBundles: [{ predicateType, bundle: { dsseEnvelope: { payload } } }],
        },
      ],
    };
  };
  expect(() => verifyPublishedProvenance(facts, "123", makeAudit())).not.toThrow();
  expect(() => verifyPublishedProvenance(facts, "123", {})).toThrow("Missing verified npm provenance");
  expect(() => verifyPublishedProvenance(facts, "123", makeAudit("c".repeat(40)))).toThrow(
    "prepared release",
  );
  expect(() => verifyPublishedProvenance(facts, "124", makeAudit())).toThrow("prepared release");
  expect(() => verifyPublishedProvenance(facts, "123", makeAudit(sha, repo, "abcd"))).toThrow(
    "prepared release",
  );
});

test("rejects archived approval gates from another source revision", async () => {
  const { verifyArchivedGates } = await import("../../tools/release-proof.js");
  const sha = "a".repeat(40);
  const checks = [
    { workflow: "ci.yml", name: "pagaqr-ci-required" },
    { workflow: "codeql.yml", name: "pagaqr-codeql" },
  ].map((check, index) => ({
    ...check,
    head_sha: sha,
    runId: index + 1,
    conclusion: "success",
    details_url: "https://github.com/pagaqr/pagaqr/actions/runs/" + String(index + 1),
  }));
  expect(() => verifyArchivedGates(checks, sha)).not.toThrow();
  expect(() =>
    verifyArchivedGates(
      checks.map((check) => ({ ...check, head_sha: "b".repeat(40) })),
      sha,
    ),
  ).toThrow("Release gate archive does not match the source revision");
  expect(() => verifyArchivedGates([checks[0], checks[0]], sha)).toThrow("Release gate archive");
  expect(() => verifyArchivedGates(checks.slice(0, 1), sha)).toThrow("Release gate archive");
  expect(() => verifyArchivedGates(checks, "c".repeat(40))).toThrow("Release gate archive");
});
