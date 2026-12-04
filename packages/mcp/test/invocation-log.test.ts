import { mkdtempDisposableSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { bindInvocationLog } from "../src/invocation-log.js";

vi.mock("node:fs", async (original) => {
  const tx = await original<typeof import("node:fs")>();
  return { ...tx, writeFileSync: vi.fn(tx.writeFileSync) };
});

test("does not invoke an operation when it cannot write the audit start", () => {
  using folder = mkdtempDisposableSync(join(tmpdir(), "pagaqr-log-start-"));
  const log = bindInvocationLog(realpathSync(folder.path));
  const operate = vi.fn(() => ({ content: [] }));
  vi.mocked(writeFileSync).mockImplementationOnce(() => {
    throw new Error("synthetic disk failure");
  });
  expect(log?.("apply_installation_template", operate)).toBeUndefined();
  expect(operate).not.toHaveBeenCalled();
});

test("keeps the actual outcome and a start record when the audit finish fails", () => {
  using folder = mkdtempDisposableSync(join(tmpdir(), "pagaqr-log-finish-"));
  const log = bindInvocationLog(realpathSync(folder.path));
  const value = { content: [], structuredContent: { status: "prepared" } };
  const operate = () => {
    vi.mocked(writeFileSync).mockImplementationOnce(() => {
      throw new Error("synthetic disk failure");
    });
    return value;
  };
  expect(log?.("apply_installation_template", operate)).toEqual({ result: value, complete: false });
  const saved = readFileSync(join(folder.path, ".pagaqr-invocations.jsonl"), "utf8");
  const records = saved
    .trim()
    .split("\n")
    .map((row): unknown => JSON.parse(row));
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({ tool: "apply_installation_template", result: "started" });
});
