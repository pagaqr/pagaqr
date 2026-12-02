import { mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { CheckManifest, RiskControl } from "../manifest/index.js";
import { jsonObject, nonemptyString, nonemptyStringArray, readCheckFile, sha256 } from "../manifest/files.js";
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

function parseEdits(value: unknown): Edit[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error("Mutation must contain at least one edit");
  const edits = value.map((item) => {
    const row = jsonObject(item, "edit");
    const path = nonemptyString(row["path"], "edit path");
    const before = nonemptyString(row["before"], "original fragment");
    const after = row["after"];
    if (typeof after !== "string" || before === after) throw new Error(`Invalid replacement for ${path}`);
    return { path, before, after };
  });
  if (new Set(edits.map(({ path }) => path)).size !== edits.length) throw new Error("Duplicate edited file");
  return edits;
}

function prepareCopy(manifest: CheckManifest, risk: RiskControl) {
  const { bytes: definition } = readCheckFile(manifest.root, risk.mutant.path);
  if (sha256(definition) !== risk.mutant.sha256) throw new Error("Mutation SHA-256 changed before execution");
  const plan = jsonObject(JSON.parse(definition.toString("utf8")), "mutation");
  const paths = nonemptyStringArray(plan["files"], "copied files");
  if (!paths.includes(risk.test.path)) throw new Error("Mutation fixture must include the declared test");
  const originals = new Map<string, Buffer>();
  for (const path of paths) {
    if (/(?:^|\/)(?:node_modules|\.git|\.env)(?:[./]|$)/.test(path))
      throw new Error(`Forbidden fixture path ${path}`);
    originals.set(path, readCheckFile(manifest.root, path).bytes);
  }
  const testBytes = originals.get(risk.test.path);
  if (!testBytes || sha256(testBytes) !== risk.test.sha256)
    throw new Error("Test bytes changed before execution");
  const edits = parseEdits(plan["edits"]);
  const updates = new Map<string, Buffer>();
  for (const { path, before, after } of edits) {
    const bytes = originals.get(path);
    if (!bytes || path === risk.test.path)
      throw new Error(`Mutation is outside the declared source: ${path}`);
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    if (text.split(before).length !== 2) throw new Error(`Mutation anchor must occur exactly once: ${path}`);
    updates.set(path, Buffer.from(text.replace(before, () => after)));
  }
  const copy = mkdtempSync(join(tmpdir(), "pagaqr-mutation-"));
  for (const [path, bytes] of originals) {
    const dest = join(copy, path);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
  }
  const dependencies = realpathSync(join(manifest.root, "node_modules"));
  symlinkSync(dependencies, join(copy, "node_modules"), process.platform === "win32" ? "junction" : "dir");
  return { copy, originals, updates, edits };
}

export async function mutateControl(
  manifest: CheckManifest,
  risk: RiskControl,
  runCase: CaseRunner,
): Promise<MutationResult> {
  if (active.has(manifest.root)) throw new Error("A mutation is already running for this root");
  active.add(manifest.root);
  try {
    const { copy, originals, updates, edits } = prepareCopy(manifest, risk);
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
      mutated = { code: null, status: "setup", assertion: "" };
    } finally {
      for (const [path, bytes] of originals) writeFileSync(readCheckFile(copy, path).path, bytes);
      hashes = [...originals].map(([path, original]) => ({
        path,
        before: sha256(original),
        restored: sha256(readFileSync(join(copy, path))),
      }));
    }
    if (hashes.some(({ before, restored }) => before !== restored))
      throw new Error("Mutation fixture restoration failed");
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
