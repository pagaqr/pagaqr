import { execFileSync } from "node:child_process";
import { existsSync, mkdtempDisposableSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { captureRoot, saveLocalSecret } from "../src/capture-store.js";
import { resolveProjectDirectory } from "../src/diagnose.js";
import { bindTemplate } from "../src/template.js";
import { build, writeJson } from "./support.js";

const io = vi.hoisted(() => ({
  shortWrite: false,
  denyReadMetadata: false,
  denyTemplateRoot: undefined as string | undefined,
  failScaffoldWriteAt: 0,
  scaffoldWrites: 0,
}));

vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  return {
    ...fs,
    lstatSync: (path: string) => {
      if (io.denyReadMetadata && path.endsWith(".env.local"))
        throw Object.assign(new Error("Synthetic metadata failure"), { code: "EACCES" });
      if (path === io.denyTemplateRoot) throw new Error("Synthetic root metadata failure");
      return fs.lstatSync(path);
    },
    writeSync: (fd: number, bytes: Buffer, offset: number, length: number, position: number | null) =>
      fs.writeSync(fd, bytes, offset, io.shortWrite ? 1 : length, position),
    writeFileSync: (file: number | string, data: string) => {
      if (typeof file === "number" && ++io.scaffoldWrites === io.failScaffoldWriteAt)
        throw new Error("Synthetic scaffold failure");
      return fs.writeFileSync(file, data);
    },
  };
});

test("rolls back an interrupted append and still blocks when local metadata is unavailable", () => {
  using scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-capture-io-"));
  execFileSync("git", ["init", "--quiet"], { cwd: scratch.path, stdio: "ignore", windowsHide: true });
  writeFileSync(join(scratch.path, ".gitignore"), ".env.local\n");
  const file = join(scratch.path, ".env.local");
  const before = "EXISTING=kept\n";
  writeFileSync(file, before);
  const secret = Buffer.from("pey-synthetic-input_73BC");
  expect(captureRoot(join(scratch.path, "missing"))).toBeUndefined();
  try {
    io.shortWrite = true;
    expect(saveLocalSecret(scratch.path, "PEY_API_KEY", secret)).toBe("blocked");
    expect(readFileSync(file, "utf8")).toBe(before);
    io.denyReadMetadata = true;
    expect(saveLocalSecret(scratch.path, "PEY_API_KEY", secret)).toBe("blocked");
    expect(readFileSync(file, "utf8")).toBe(before);
    expect(existsSync(join(scratch.path, ".pagaqr-capture-lock"))).toBe(false);
  } finally {
    io.shortWrite = false;
    io.denyReadMetadata = false;
    secret.fill(0);
  }
});

test("removes its partial generation on a write failure and permits a retry", () => {
  build();
  using scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-template-io-"));
  writeJson(join(scratch.path, "package.json"), { name: "synthetic-store" });
  const apply = bindTemplate(resolveProjectDirectory(scratch.path));
  try {
    io.denyTemplateRoot = realpathSync(scratch.path);
    expect(apply()).toBe("unavailable");
    expect(existsSync(join(scratch.path, "pagaqr-installation"))).toBe(false);
    io.denyTemplateRoot = undefined;
    io.failScaffoldWriteAt = 3;
    expect(apply()).toBe("unavailable");
    expect(io.scaffoldWrites).toBe(3);
    expect(existsSync(join(scratch.path, "pagaqr-installation"))).toBe(false);
  } finally {
    io.denyTemplateRoot = undefined;
    io.failScaffoldWriteAt = 0;
  }
  expect(apply()).toBe("prepared");
});
