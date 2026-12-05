import { isUtf8 } from "node:buffer";
import { execFileSync } from "node:child_process";
import {
  existsSync,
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
  ".git",
  "node_modules",
  ".pagaqr-mutation-status.json",
  ".pagaqr-mutation-evidence.json",
]);

function listFixturePaths(directory: string, prefix = ""): string[] {
  const root = prefix === "";
  const paths: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules" || (root && CHECK_PATHS.has(entry.name))) continue;
    const name = prefix + entry.name;
    paths.push(name);
    if (entry.isDirectory()) paths.push(...listFixturePaths(join(directory, entry.name), name + "/"));
  }
  return paths.sort();
}

/** Copy files Git exposes without copying metadata, credentials or dependency installations. */
function workspacePaths(root: string): string[] {
  const listed = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  });
  return [...new Set(listed.split("\0").filter(Boolean))].filter(
    (path) => !forbiddenPath(path) || /(?:^|\/)\.env\.example$/.test(path),
  );
}

function forbiddenPath(path: string): boolean {
  return /(?:^|\/)(?:node_modules|\.git|\.env|temp)(?:[./]|$)/.test(path);
}

function linkDependencies(root: string, copy: string, workspace: boolean, paths: Iterable<string>): void {
  const folders = new Set(["."]);
  if (workspace) {
    for (const path of paths) {
      if (path.endsWith("/package.json")) folders.add(dirname(path));
    }
  }
  for (const folder of folders) {
    const original = join(root, folder, "node_modules");
    if (folder !== "." && !existsSync(original)) continue;
    symlinkSync(
      realpathSync(original),
      join(copy, folder, "node_modules"),
      process.platform === "win32" ? "junction" : "dir",
    );
  }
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

function prepareCopy(manifest: CheckManifest, risk: RiskControl, directory: string) {
  const { bytes: definition } = readCheckFile(manifest.root, risk.mutant.path);
  if (sha256(definition) !== risk.mutant.sha256)
    throw new CheckDiagnostic("Mutation SHA-256 changed before execution");
  const plan = parseCheckJson(definition, risk.mutant.path);
  const workspace = plan["workspace"] === true;
  const paths = nonemptyStringArray(plan["files"], "copied files");
  if (!paths.includes(risk.test.path))
    throw new CheckDiagnostic("Mutation fixture must include the declared test");
  const originals = new Map<string, Buffer>();
  for (const path of paths) {
    if (forbiddenPath(path)) throw new CheckDiagnostic("Forbidden fixture path in copied files");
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
  const copy = realpathSync(mkdtempSync(join(directory, "pagaqr-mutation-")));
  if (workspace) {
    for (const path of workspacePaths(manifest.root)) {
      if (!originals.has(path)) originals.set(path, readCheckFile(manifest.root, path).bytes);
    }
  }
  for (const [path, bytes] of originals) {
    const dest = join(copy, path);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
  }
  const initialPaths = listFixturePaths(copy);
  linkDependencies(manifest.root, copy, workspace, originals.keys());
  if (workspace) execFileSync("git", ["init", "--quiet"], { cwd: copy, windowsHide: true });
  return { copy, originals, updates, edits, initialPaths, workspace };
}

export async function mutateControl(
  manifest: CheckManifest,
  risk: RiskControl,
  runCase: CaseRunner,
  directory = tmpdir(),
): Promise<MutationResult> {
  if (active.has(manifest.root)) throw new CheckDiagnostic("A mutation is already running for this root");
  active.add(manifest.root);
  try {
    const { copy, originals, updates, edits, initialPaths, workspace } = prepareCopy(
      manifest,
      risk,
      directory,
    );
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
      const restoredFiles = workspace ? [...originals].filter(([path]) => updates.has(path)) : [...originals];
      for (const [path, bytes] of originals) {
        const file = readCheckFile(copy, path);
        if (!file.bytes.equals(bytes)) writeFileSync(file.path, bytes);
      }
      hashes = [...restoredFiles].map(([path, original]) => ({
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
