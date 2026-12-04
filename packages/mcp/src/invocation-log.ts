import { closeSync, fstatSync, lstatSync, openSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const LOG_NAME = ".pagaqr-invocations.jsonl";
const MAX_BYTES = 1024 * 1024;

type Result = { content: unknown; isError?: boolean };

export function bindInvocationLog(root: string | undefined) {
  if (root === undefined) return undefined;
  const directory = lstatSync(root);
  if (!directory.isDirectory()) return undefined;
  const path = join(root, LOG_NAME);

  return function log<T extends Result>(tool: string, invoke: () => T): T | undefined {
    try {
      const current = lstatSync(root);
      if (
        !current.isDirectory() ||
        current.dev !== directory.dev ||
        current.ino !== directory.ino ||
        realpathSync(root) !== root
      )
        return undefined;
      const before = lstatSync(path, { throwIfNoEntry: false });
      if (before && (!before.isFile() || before.nlink !== 1 || realpathSync(path) !== path)) return undefined;
      const file = openSync(path, before ? "a" : "ax", 0o600);
      try {
        const opened = fstatSync(file);
        if (
          !opened.isFile() ||
          opened.nlink !== 1 ||
          opened.size + 256 > MAX_BYTES ||
          (before && (before.dev !== opened.dev || before.ino !== opened.ino))
        )
          return undefined;

        const result = invoke();
        const entry = { at: new Date().toISOString(), tool, result: result.isError ? "error" : "ok" };
        writeFileSync(file, JSON.stringify(entry) + "\n");
        return result;
      } finally {
        closeSync(file);
      }
    } catch {
      return undefined;
    }
  };
}
