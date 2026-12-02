import { isUtf8 } from "node:buffer";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { CheckManifest, RiskControl } from "../manifest/index.js";
import {
  CheckDiagnostic,
  jsonObject,
  nonemptyString,
  nonemptyStringArray,
  parseCheckJson,
  readCheckFile,
  sha256,
} from "../manifest/files.js";
import type { CaseResult, CaseRunner } from "../manifest/runner.js";

interface Edit {
  path: string;
  before: string;
  after: string;
}

interface MutationHash {
  path: string;
  before: string;
  restored: string;
}

export interface MutationResult {
  status: CaseResult["status"] | "detected" | "survived" | "invalid" | "control-failed";
  copy: string;
  restored: boolean;
  hashes: MutationHash[];
  evidenceFile?: string;
  control: CaseResult;
  mutated?: CaseResult;
}

const active = new Set<string>();
const CHECK_PATHS = new Set([
  "node_modules",
  ".pagaqr-mutation-status.json",
  ".pagaqr-mutation-evidence.json",
]);

function listFixturePaths(directory: string, prefix = ""): string[] {
  const root = prefix === "";
  const paths: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (root && CHECK_PATHS.has(entry.name)) continue;
    const name = prefix + entry.name;
    paths.push(name);
    if (entry.isDirectory()) paths.push(...listFixturePaths(join(directory, entry.name), name + "/"));
  }
  return paths.sort();
}

function parseEdits(value: unknown): Edit[] {
  if (!Array.isArray(value) || value.length === 0)
    throw new CheckDiagnostic("Mutation must contain at least one edit");
  const edits = value.map((item) => {
    const row = jsonObject(item, "edit");
    const path = nonemptyString(row["path"], "edit path");
    const before = nonemptyString(row["before"], "original fragment");
    const after = row["after"];
    if (typeof after !== "string" || before === after)
      throw new CheckDiagnostic("Invalid replacement in mutation edit");
    return { path, before, after };
  });
  if (new Set(edits.map(({ path }) => path)).size !== edits.length)
    throw new CheckDiagnostic("Duplicate edited file");
  return edits;
}

function prepareCopy(manifest: CheckManifest, risk: RiskControl) {
  const { bytes: definition } = readCheckFile(manifest.root, risk.mutant.path);
  if (sha256(definition) !== risk.mutant.sha256)
    throw new CheckDiagnostic("Mutation SHA-256 changed before execution");
  const plan = parseCheckJson(definition, risk.mutant.path);
  const paths = nonemptyStringArray(plan["files"], "copied files");
  if (!paths.includes(risk.test.path))
    throw new CheckDiagnostic("Mutation fixture must include the declared test");
  const originals = new Map<string, Buffer>();
  for (const path of paths) {
    if (/(?:^|\/)(?:node_modules|\.git|\.env)(?:[./]|$)/.test(path))
      throw new CheckDiagnostic("Forbidden fixture path in copied files");
    originals.set(path, readCheckFile(manifest.root, path).bytes);
  }
  const testBytes = originals.get(risk.test.path);
  if (!testBytes || sha256(testBytes) !== risk.test.sha256)
    throw new CheckDiagnostic("Test bytes changed before execution");
  const edits = parseEdits(plan["edits"]);
  const updates = new Map<string, Buffer>();
  for (const { path, before, after } of edits) {
    const bytes = originals.get(path);
    if (!bytes || path === risk.test.path)
      throw new CheckDiagnostic("Mutation is outside the declared source");
    if (!isUtf8(bytes)) throw new CheckDiagnostic(`Invalid UTF-8 in mutation source: ${path}`);
    const text = bytes.toString("utf8");
    if (text.split(before).length !== 2) {
      throw new CheckDiagnostic(`Mutation anchor must occur exactly once: ${path}`);
    }
    updates.set(path, Buffer.from(text.replace(before, () => after)));
  }
  // Canonical path: on macOS the temporary directory is a symlink (/var → /private/var).
  const copy = realpathSync(mkdtempSync(join(tmpdir(), "pagaqr-mutation-")));
  for (const [path, bytes] of originals) {
    const dest = join(copy, path);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
  }
  const initialPaths = listFixturePaths(copy);
  const dependencies = realpathSync(join(manifest.root, "node_modules"));
  symlinkSync(dependencies, join(copy, "node_modules"), process.platform === "win32" ? "junction" : "dir");
  return { copy, originals, updates, edits, initialPaths };
}

export async function mutateControl(
  manifest: CheckManifest,
  risk: RiskControl,
  runCase: CaseRunner,
): Promise<MutationResult> {
  if (active.has(manifest.root)) throw new CheckDiagnostic("A mutation is already running for this root");
  active.add(manifest.root);
  try {
    const { copy, originals, updates, edits, initialPaths } = prepareCopy(manifest, risk);
    const journal = join(copy, ".pagaqr-mutation-status.json");
    const control = await runCase(copy, risk.test);
    if (control.status !== "passed" || control.code !== 0) {
      return { status: "control-failed", copy, restored: true, hashes: [], control };
    }
    let mutated: CaseResult;
    let hashes: MutationHash[] = [];
    writeFileSync(journal, JSON.stringify({ state: "mutating", paths: [...updates.keys()] }));
    try {
      for (const [path, bytes] of updates) writeFileSync(readCheckFile(copy, path).path, bytes);
      mutated = await runCase(copy, risk.test);
    } catch {
      mutated = { code: null, status: "setup", assertion: "", executedTests: 0 };
    } finally {
      for (const [path, bytes] of originals) writeFileSync(readCheckFile(copy, path).path, bytes);
      hashes = [...originals].map(([path, original]) => ({
        path,
        before: sha256(original),
        restored: sha256(readFileSync(join(copy, path))),
      }));
    }
    if (hashes.some(({ before, restored }) => before !== restored))
      throw new CheckDiagnostic("Mutation fixture restoration failed");
    if (JSON.stringify(listFixturePaths(copy)) !== JSON.stringify(initialPaths))
      throw new CheckDiagnostic("Mutation fixture paths changed during execution");
    writeFileSync(journal, JSON.stringify({ state: "restored", hashes }));
    const status =
      mutated.code === 0 && mutated.status === "passed"
        ? "survived"
        : mutated.code !== null && mutated.code !== 0 && mutated.status === "assertion"
          ? "detected"
          : mutated.status;
    const evidenceFile = join(copy, ".pagaqr-mutation-evidence.json");
    writeFileSync(
      evidenceFile,
      JSON.stringify({
        manifestSha256: manifest.sha256,
        controlCount: manifest.controls.length,
        risk,
        status,
        edits,
        control,
        mutated,
        hashes,
      }),
      { mode: 0o600 },
    );
    return { status, copy, evidenceFile, restored: true, hashes, control, mutated };
  } finally {
    active.delete(manifest.root);
  }
}
