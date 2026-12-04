import { randomUUID } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, openSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const LOG_NAME = ".pagaqr-invocations.jsonl";
const MAX_BYTES = 1024 * 1024;

type Result = { content: unknown; isError?: boolean };

export function bindInvocationLog(root: string | undefined) {
  if (root === undefined) return undefined;
  const directory = lstatSync(root);
  if (!directory.isDirectory()) return undefined;
  const path = join(root, LOG_NAME);

  return function log<T extends Result>(
    tool: string,
    invoke: () => T,
  ): { result: T; complete: boolean } | undefined {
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
      // Sync writes at open time. Node's permission model rejects a separate fsync on the descriptor.
      const appendOnly = constants.O_WRONLY | constants.O_APPEND | constants.O_SYNC;
      const file = openSync(
        path,
        before ? appendOnly : appendOnly | constants.O_CREAT | constants.O_EXCL,
        0o600,
      );
      try {
        const opened = fstatSync(file);
        if (
          !opened.isFile() ||
          opened.nlink !== 1 ||
          opened.size + 512 > MAX_BYTES ||
          (before && (before.dev !== opened.dev || before.ino !== opened.ino))
        )
          return undefined;

        const invocationId = randomUUID();
        const append = (result: "started" | "error" | "ok") => {
          const entry = { at: new Date().toISOString(), invocationId, tool, result };
          writeFileSync(file, JSON.stringify(entry) + "\n");
        };
        append("started");
        let result: T;
        try {
          result = invoke();
        } catch {
          append("error");
          return undefined;
        }
        try {
          append(result.isError ? "error" : "ok");
          return { result, complete: true };
        } catch {
          // The operation already took effect. Its response stays authoritative if the disk fails.
          return { result, complete: false };
        }
      } finally {
        try {
          closeSync(file);
        } catch {
          // A close failure cannot change the outcome written or returned above.
        }
      }
    } catch {
      return undefined;
    }
  };
}
