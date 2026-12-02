import { realpathSync } from "node:fs";
import {
  jsonObject,
  nonemptyString,
  nonemptyStringArray,
  readCheckFile,
  readCheckJson,
  sha256,
} from "./files.js";
import { assertTestsEnabled } from "./test-source.js";

interface ArtifactRef {
  path: string;
  sha256: string;
}

export interface RiskControl {
  id: string;
  references: string[];
  test: ArtifactRef & { name: string };
  mutant: ArtifactRef;
}

export interface CheckManifest {
  root: string;
  version: 1;
  sha256: string;
  controls: RiskControl[];
}

function readArtifact(
  root: string,
  entry: Record<string, unknown>,
  label: string,
): ArtifactRef & { bytes: Buffer } {
  const path = nonemptyString(entry["path"], `${label} path`);
  const expected = nonemptyString(entry["sha256"], `${label} SHA-256`);
  if (!/^[a-f0-9]{64}$/i.test(expected)) throw new Error(`Invalid SHA-256 for ${path}`);
  const { bytes } = readCheckFile(root, path);
  if (sha256(bytes) !== expected.toLowerCase()) throw new Error(`SHA-256 mismatch for ${path}`);
  return { path, sha256: expected.toLowerCase(), bytes };
}

function parseControl(root: string, entry: unknown): RiskControl {
  const control = jsonObject(entry, "control");
  const id = nonemptyString(control["id"], "control id");
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/.test(id)) throw new Error(`Invalid control id: ${id}`);
  const references = nonemptyStringArray(control["references"], `${id} reference`);
  if (
    references.some(
      (ref) => !/^(CWE-[1-9][0-9]*|ASVS:v[0-9]+\.[0-9]+\.[0-9]+-[0-9]+\.[0-9]+\.[0-9]+)$/.test(ref),
    )
  ) {
    throw new Error(`Invalid ASVS or CWE reference for ${id}`);
  }
  const test = jsonObject(control["test"], `${id} test`);
  const testFile = readArtifact(root, test, `${id} test`);
  const mutant = readArtifact(root, jsonObject(control["mutant"], `${id} mutant`), `${id} mutant`);
  assertTestsEnabled(testFile.path, testFile.bytes.toString("utf8"));
  return {
    id,
    references,
    test: {
      path: testFile.path,
      sha256: testFile.sha256,
      name: nonemptyString(test["name"], `${id} test name`),
    },
    mutant: { path: mutant.path, sha256: mutant.sha256 },
  };
}

export function loadManifest(root: string): CheckManifest {
  const canonicalRoot = realpathSync(root);
  const { bytes: manifestBytes } = readCheckFile(canonicalRoot, "pagaqr.check.json");
  const manifest = jsonObject(JSON.parse(manifestBytes.toString("utf8")), "manifest");
  const inventory = readCheckJson(canonicalRoot, "pagaqr.inventory.json");
  if (
    manifest["version"] !== 1 ||
    !Array.isArray(manifest["controls"]) ||
    manifest["controls"].length === 0
  ) {
    throw new Error("A version 1 manifest with at least one control is required");
  }
  const expected = new Set(nonemptyStringArray(inventory["requiredControls"], "required controls"));
  const expectedArtifacts = new Set(nonemptyStringArray(inventory["artifacts"], "artifacts"));
  const controls = manifest["controls"].map((entry) => parseControl(canonicalRoot, entry));
  const received = new Set<string>();
  const artifacts = new Set<string>();
  for (const control of controls) {
    if (received.has(control.id) || !expected.has(control.id))
      throw new Error(`Unexpected or duplicate control ${control.id}`);
    received.add(control.id);
    artifacts.add(control.test.path);
    artifacts.add(control.mutant.path);
  }
  for (const id of expected) {
    if (!received.has(id)) throw new Error(`Expected control ${id} has no executable test`);
  }
  const mismatch =
    [...expectedArtifacts].find((path) => !artifacts.has(path)) ??
    [...artifacts].find((path) => !expectedArtifacts.has(path));
  if (mismatch) throw new Error(`Unexpected or orphaned artifact ${mismatch}`);
  return { root: canonicalRoot, version: 1, sha256: sha256(manifestBytes), controls };
}
