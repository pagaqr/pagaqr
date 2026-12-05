import { realpathSync } from "node:fs";
import {
  assertArtifactPath,
  CheckDiagnostic,
  jsonObject,
  nonemptyString,
  nonemptyStringArray,
  parseCheckJson,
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
  externalReason?: string;
  test: ArtifactRef & { name: string; project?: string };
  mutant: ArtifactRef;
}

export interface CheckManifest {
  root: string;
  version: 1;
  sha256: string;
  controls: RiskControl[];
  pendingControls: PendingControl[];
  notCovered: UncoveredRisk[];
}

interface UncoveredRisk {
  id: string;
  reason: string;
}

interface PendingControl {
  id: string;
  owner: string;
  phase: number;
}

const CONTROL_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;
const REFERENCES = [
  /^CWE-[1-9][0-9]*$/,
  /^(?:ASVS:)?v[0-9]+\.[0-9]+\.[0-9]+-[0-9]+\.[0-9]+\.[0-9]+$/,
  /^API(?:[1-9]|10):2023$/,
  /^(?:SSDF )?(?:PO|PS|PW|RV)\.[1-9][0-9]*\.[1-9][0-9]*$/,
  /^LLM(?:0[1-9]|10):202[56]$/,
  /^ASI(?:0[1-9]|10)$/,
  /^MCP(?:0[1-9]|10):2025$/,
];

function parseUncovered(value: unknown, classified: ReadonlySet<string>): UncoveredRisk[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new CheckDiagnostic("Invalid uncovered risks");
  const ids = new Set(classified);
  return value.map((item) => {
    const row = jsonObject(item, "uncovered risk");
    const id = nonemptyString(row["id"], "uncovered risk id");
    if (!CONTROL_ID.test(id)) throw new CheckDiagnostic("Invalid uncovered risk id");
    if (ids.has(id)) throw new CheckDiagnostic(`Duplicate risk classification for ${id}`);
    ids.add(id);
    return { id, reason: nonemptyString(row["reason"], `${id} exclusion reason`) };
  });
}

function parsePending(value: unknown, required: ReadonlySet<string>): PendingControl[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new CheckDiagnostic("Invalid pending controls inventory");
  const ids = new Set(required);
  return value.map((row) => {
    const { id, owner, phase } = jsonObject(row, "pending control");
    if (
      typeof id !== "string" ||
      !CONTROL_ID.test(id) ||
      ids.has(id) ||
      typeof owner !== "string" ||
      !owner.trim() ||
      typeof phase !== "number" ||
      !Number.isSafeInteger(phase) ||
      phase < 1
    ) {
      throw new CheckDiagnostic("Pending controls require a unique id, owner and positive phase");
    }
    ids.add(id);
    return { id, owner, phase };
  });
}

function readArtifact(
  root: string,
  entry: Record<string, unknown>,
  label: string,
): ArtifactRef & { bytes: Buffer } {
  const path = nonemptyString(entry["path"], `${label} path`);
  const expected = nonemptyString(entry["sha256"], `${label} SHA-256`);
  if (!/^[a-f0-9]{64}$/i.test(expected)) throw new CheckDiagnostic(`Invalid SHA-256 for ${label}`);
  const { bytes } = readCheckFile(root, path);
  if (sha256(bytes) !== expected.toLowerCase()) {
    throw new CheckDiagnostic(`SHA-256 mismatch for ${path}`);
  }
  return { path, sha256: expected.toLowerCase(), bytes };
}

function parseControl(root: string, entry: unknown): RiskControl {
  const control = jsonObject(entry, "control");
  const id = nonemptyString(control["id"], "control id");
  if (!CONTROL_ID.test(id)) throw new CheckDiagnostic("Invalid control id");
  let references: string[];
  try {
    references = nonemptyStringArray(control["references"], `${id} reference`);
  } catch {
    throw new CheckDiagnostic(`Invalid risk reference for ${id}`);
  }
  if (references.some((reference) => !REFERENCES.some((pattern) => pattern.test(reference)))) {
    throw new CheckDiagnostic(`Invalid risk reference for ${id}`);
  }
  const test = jsonObject(control["test"], `${id} test`);
  const project = test["project"];
  if (
    project !== undefined &&
    (typeof project !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(project))
  ) {
    throw new CheckDiagnostic(`Invalid Vitest project for ${id}`);
  }
  const testFile = readArtifact(root, test, `${id} test`);
  const mutant = readArtifact(root, jsonObject(control["mutant"], `${id} mutant`), `${id} mutant`);
  const externalReason = control["externalReason"];
  assertTestsEnabled(testFile.path, testFile.bytes.toString("utf8"));
  return {
    id,
    references,
    ...(externalReason === undefined
      ? {}
      : { externalReason: nonemptyString(externalReason, `${id} external scope reason`) }),
    test: {
      path: testFile.path,
      sha256: testFile.sha256,
      name: nonemptyString(test["name"], `${id} test name`),
      ...(project === undefined ? {} : { project }),
    },
    mutant: { path: mutant.path, sha256: mutant.sha256 },
  };
}

export function loadManifest(root: string): CheckManifest {
  const canonicalRoot = realpathSync(root);
  const { bytes: manifestBytes } = readCheckFile(canonicalRoot, "pagaqr.check.json");
  const manifest = parseCheckJson(manifestBytes, "pagaqr.check.json");
  const inventory = readCheckJson(canonicalRoot, "pagaqr.inventory.json");
  if (
    manifest["version"] !== 1 ||
    !Array.isArray(manifest["controls"]) ||
    manifest["controls"].length === 0
  ) {
    throw new CheckDiagnostic("A version 1 manifest with at least one control is required");
  }
  const expected = new Set(nonemptyStringArray(inventory["requiredControls"], "required controls"));
  const pendingControls = parsePending(inventory["pendingControls"], expected);
  const expectedArtifacts = new Set(nonemptyStringArray(inventory["artifacts"], "artifacts"));
  for (const path of expectedArtifacts) assertArtifactPath(path);
  const controls = manifest["controls"].map((entry) => parseControl(canonicalRoot, entry));
  const received = new Set<string>();
  const artifacts = new Set<string>();
  for (const control of controls) {
    if (received.has(control.id) || !expected.has(control.id))
      throw new CheckDiagnostic(`Unexpected or duplicate control ${control.id}`);
    received.add(control.id);
    artifacts.add(control.test.path);
    artifacts.add(control.mutant.path);
  }
  for (const id of expected) {
    if (!received.has(id)) {
      throw new CheckDiagnostic(
        CONTROL_ID.test(id)
          ? `Expected control ${id} has no executable test`
          : "Invalid inventory control id",
      );
    }
  }
  const mismatch =
    [...expectedArtifacts].find((path) => !artifacts.has(path)) ??
    [...artifacts].find((path) => !expectedArtifacts.has(path));
  if (mismatch) throw new CheckDiagnostic(`Unexpected or orphaned artifact ${mismatch}`);
  const notCovered = parseUncovered(
    manifest["notCovered"],
    new Set([...expected, ...pendingControls.map(({ id }) => id)]),
  );
  return {
    root: canonicalRoot,
    version: 1,
    sha256: sha256(manifestBytes),
    controls,
    pendingControls,
    notCovered,
  };
}
