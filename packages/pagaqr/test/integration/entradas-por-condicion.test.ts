import { execSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { rolldown } from "rolldown";
import { beforeAll, describe, expect, test } from "vitest";

const PACKAGE_DIR = join(import.meta.dirname, "..", "..");

function runNode(args: string[]) {
  return spawnSync(process.execPath, args, { cwd: PACKAGE_DIR, encoding: "utf8" });
}

/** Bundles a consumer module that imports pagaqr, as a store's bundler would, and returns the code. */
async function bundleForBrowser(consumer: string): Promise<string> {
  const entry = join(PACKAGE_DIR, "test", "integration", "__bundle_entry__.ts");
  const build = await rolldown({
    input: entry,
    platform: "browser",
    resolve: { conditionNames: ["browser", "import", "default"] },
    logLevel: "silent",
    plugins: [
      {
        name: "virtual-consumer",
        resolveId: (id) => (id === entry ? id : null),
        load: (id) => (id === entry ? consumer : null),
      },
    ],
  });
  try {
    const { output } = await build.generate({ format: "esm" });
    return output.map((chunk) => (chunk.type === "chunk" ? chunk.code : "")).join("\n");
  } finally {
    await build.close();
  }
}

const IMPORT_ENTRY = "const m = await import('pagaqr'); process.stdout.write(String(m.PAGAQR_ENTRY));";

describe("conditional entry points", () => {
  beforeAll(() => {
    execSync("pnpm run build", { cwd: PACKAGE_DIR, stdio: "pipe" });
  }, 120_000);

  test("plain Node resolves the server entry", () => {
    expect(runNode(["--input-type=module", "-e", IMPORT_ENTRY]).stdout).toBe("server");
  });

  test("the react-server condition resolves the server entry", () => {
    const result = runNode(["--conditions=react-server", "--input-type=module", "-e", IMPORT_ENTRY]);
    expect(result.stdout).toBe("server");
  });

  test("the browser receives the guard, which throws", () => {
    const result = runNode(["--conditions=browser", "--input-type=module", "-e", IMPORT_ENTRY]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("pagaqr: este módulo solo corre en el servidor");
  });

  test("CommonJS can require the package without a top-level await error", () => {
    const result = runNode(["-e", "process.stdout.write(String(require('pagaqr').PAGAQR_ENTRY))"]);
    expect(result.stderr).not.toContain("ERR_REQUIRE_ASYNC_MODULE");
    expect(result.stdout).toBe("server");
  });

  // Bundlers drop side-effect-only imports from packages marked free of side effects, and the guard
  // is nothing but side effects. Breaks with: "sideEffects": false in package.json, or a list that
  // leaves out ./dist/throw-in-browser.js.
  test("a browser bundle keeps the guard", async () => {
    expect(await bundleForBrowser("import 'pagaqr';\n")).toContain(
      "pagaqr: este módulo solo corre en el servidor",
    );
  });

  test("the server entry does not import server-only", () => {
    expect(readFileSync(join(PACKAGE_DIR, "dist", "index.js"), "utf8")).not.toContain("server-only");
  });

  test("every condition receives its entry point", () => {
    const plain = runNode(["--input-type=module", "-e", IMPORT_ENTRY]);
    expect(plain.stdout).toBe("server");

    const reactServer = runNode(["--conditions=react-server", "--input-type=module", "-e", IMPORT_ENTRY]);
    expect(reactServer.stdout).toBe("server");

    const browser = runNode(["--conditions=browser", "--input-type=module", "-e", IMPORT_ENTRY]);
    expect(browser.status).not.toBe(0);
    expect(browser.stderr).toContain("pagaqr: este módulo solo corre en el servidor");

    const commonJs = runNode(["-e", "process.stdout.write(String(require('pagaqr').PAGAQR_ENTRY))"]);
    expect(commonJs.stderr).not.toContain("ERR_REQUIRE_ASYNC_MODULE");
    expect(commonJs.stdout).toBe("server");

    const serverEntry = readFileSync(join(PACKAGE_DIR, "dist", "index.js"), "utf8");
    expect(serverEntry).not.toContain("server-only");
  });

  // Breaks with: dropping the browser condition of one subpath from package.json exports.
  test("refuses every server entry in a client bundle", async () => {
    for (const entry of ["pagaqr/pey", "pagaqr/fetch", "pagaqr/app"]) {
      const load = `await import('${entry}'); process.stdout.write('loaded');`;
      expect(runNode(["--input-type=module", "-e", load]).stdout, entry).toBe("loaded");
      expect(runNode(["--conditions=react-server", "--input-type=module", "-e", load]).stdout, entry).toBe(
        "loaded",
      );
      const browser = runNode(["--conditions=browser", "--input-type=module", "-e", load]);
      expect(browser.status, entry).not.toBe(0);
      expect(browser.stderr, entry).toContain("pagaqr: este módulo solo corre en el servidor");
      expect(await bundleForBrowser(`import '${entry}';\n`), entry).toContain(
        "pagaqr: este módulo solo corre en el servidor",
      );
    }
  });
});
