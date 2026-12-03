import { spawnSync } from "node:child_process";
import {
  existsSync,
  globSync,
  linkSync,
  mkdtempDisposableSync,
  mkdirSync,
  readFileSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { usesCatalogue } from "../src/catalogue.js";
import { resolveProjectDirectory } from "../src/diagnose.js";
import { bindTemplate } from "../src/template.js";
import { build, PACKAGE, requestMcp, writeJson } from "./support.js";

const ROOT = join(PACKAGE, "..", "..");
const LIST = { method: "tools/call", params: { name: "installation_catalog" } };
const DIAGNOSE = { method: "tools/call", params: { name: "diagnose_installation" } };
const APPLY = {
  method: "tools/call",
  params: { name: "apply_installation_template", arguments: { profile: "next-postgres" } },
};
const TOOL_LIST = { method: "tools/list" };
const CANARY = "synthetic-template-data-89238";
let entry: string | undefined;
const executable = () => (entry ??= build());
const templateFor = (directory: string) => bindTemplate(resolveProjectDirectory(directory));

function project(data: Record<string, unknown> = {}) {
  const folder = mkdtempDisposableSync(join(tmpdir(), "pagaqr-installer-fixture-"));
  writeJson(join(folder.path, "package.json"), { name: "synthetic-store", note: CANARY, ...data });
  writeFileSync(join(folder.path, ".env.local"), CANARY);
  return folder;
}

async function call(
  directory: string,
  requests: readonly { method: string; params?: object }[] = [LIST, APPLY],
  allowWrite = true,
) {
  return requestMcp(executable(), directory, requests, {
    installer: true,
    templateWrite: allowWrite,
    canary: CANARY,
  });
}

test("lists the local preview without claiming published recipes", async () => {
  using scratch = project();
  const { results } = await call(scratch.path, [LIST]);
  expect(results[0]).toMatchObject({
    structuredContent: { published: [], preview: { profile: "next-postgres", checkout: "pending" } },
  });
});

test("diagnoses and prepares a project beneath a linked directory", async () => {
  using scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-linked-project-"));
  const realParent = join(scratch.path, "real");
  const alias = join(scratch.path, "alias");
  const realProject = join(realParent, "store");
  const modules = join(realProject, "node_modules");
  const packaged = join(".pnpm", "pagaqr@1.0.0", "node_modules", "pagaqr");
  const linkType = process.platform === "win32" ? "junction" : "dir";
  mkdirSync(join(modules, packaged), { recursive: true });
  writeJson(join(realProject, "package.json"), { name: "synthetic-store" });
  writeJson(join(modules, packaged, "package.json"), { name: "pagaqr", version: "1.0.0" });
  symlinkSync(realParent, alias, linkType);
  const projectAlias = join(alias, "store");
  symlinkSync(join(projectAlias, "node_modules", packaged), join(modules, "pagaqr"), linkType);

  const { results } = await requestMcp(executable(), projectAlias, [DIAGNOSE, APPLY], {
    installer: true,
    templateWrite: true,
    useProjectAlias: true,
  });
  expect(results[0]).toMatchObject({
    structuredContent: { project: "found", packages: [{ name: "pagaqr", installed: "present" }] },
  });
  expect(results[1]).toMatchObject({ structuredContent: { status: "prepared" } });
  expect(readFileSync(join(realProject, "pagaqr-installation", "payment-routes.ts"), "utf8")).toContain(
    "createPagaqr",
  );
});

test("applies only the selected local preview in an isolated directory", async () => {
  using scratch = project();
  const manifestPath = join(scratch.path, "package.json");
  const before = readFileSync(manifestPath);
  const { results, stdout, stderr } = await call(scratch.path, [LIST, APPLY, APPLY]);
  expect(results[1]).toMatchObject({
    structuredContent: { status: "prepared", directory: "pagaqr-installation", checkout: "pending" },
  });
  expect(results[2]).toMatchObject({ structuredContent: { error: "conflict" }, isError: true });
  const directory = join(scratch.path, "pagaqr-installation");
  expect(readFileSync(join(directory, "payment-routes.ts"), "utf8")).toContain("createNoticeRoute");
  expect(readFileSync(join(directory, ".env.example"), "utf8")).toBe("PEY_API_KEY=\nPEY_WEBHOOK_SECRET=\n");
  const listed = results[0] as { structuredContent: { preview: unknown } };
  expect(JSON.parse(readFileSync(join(directory, "compatibility.json"), "utf8"))).toEqual(
    listed.structuredContent.preview,
  );
  expect(existsSync(join(scratch.path, "node_modules"))).toBe(false);
  expect(readFileSync(join(scratch.path, ".env.local"), "utf8")).toBe(CANARY);
  expect(readFileSync(manifestPath)).toEqual(before);
  expect(stdout + stderr).not.toContain(CANARY);
});

test("compares the catalogue pins to the workspace and installs no dependencies", async () => {
  using scratch = project();
  const { results } = await call(scratch.path, [LIST]);
  const { structuredContent } = results[0] as {
    structuredContent: {
      preview: {
        node: string;
        dependencies: Record<string, string>;
        devDependencies: Record<string, string>;
        workspace: Record<string, string>;
      };
      firstParty: Record<string, string>;
    };
  };
  const { preview, firstParty } = structuredContent;
  const workspace = parse(readFileSync(join(ROOT, "pnpm-workspace.yaml"), "utf8")) as {
    catalog: Record<string, string>;
  };
  for (const [name, version] of Object.entries({ ...preview.dependencies, ...preview.devDependencies })) {
    expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
    expect(workspace.catalog[name]).toBe(version);
  }
  expect(preview.node).toBe(readFileSync(join(ROOT, ".node-version"), "utf8").trim());
  for (const [name, version] of Object.entries(firstParty)) {
    const packageName = name.split("/").at(-1) ?? "";
    const actual = JSON.parse(readFileSync(join(ROOT, "packages", packageName, "package.json"), "utf8")) as {
      name: string;
      version: string;
    };
    expect(actual).toMatchObject({ name, version });
  }
  expect(Object.keys(preview.workspace)).toEqual(["pagaqr", "@pagaqr/postgres", "@pagaqr/checkout-react"]);
  for (const [name, version] of Object.entries(preview.workspace)) {
    expect(version, name).toBe(firstParty[name]);
  }
  expect(existsSync(join(scratch.path, "node_modules"))).toBe(false);
});

test("rejects a payment dependency outside the catalogue", async () => {
  for (const candidate of [
    { dependencies: { "@foreign/pagaqr-addon": "1.0.0" } },
    { optionalDependencies: { utility: "npm:@foreign/pagaqr-addon@1.0.0" } },
    { optionalDependencies: { utility: "workspace:pagaqr@*" } },
    { devDependencies: { utility: "workspace:@pagaqr/postgres@*" } },
    { peerDependencies: { pagaqr: "0.0.1" } },
    { bundledDependencies: ["@foreign/pagaqr-addon"] },
  ]) {
    using scratch = project(candidate);
    const { results, stdout } = await call(scratch.path, [APPLY]);
    expect(results[0], JSON.stringify(candidate)).toMatchObject({
      isError: true,
      structuredContent: { error: "dependency_outside_catalogue" },
    });
    expect(usesCatalogue(candidate)).toBe(false);
    expect(stdout).not.toContain("@foreign/pagaqr-addon");
    expect(existsSync(join(scratch.path, "pagaqr-installation"))).toBe(false);
  }
  using pinned = project({ dependencies: { pagaqr: "workspace:0.0.0" } });
  expect((await call(pinned.path, [APPLY])).results[0]).toMatchObject({
    structuredContent: { status: "prepared" },
  });
});

test("rejects extra arguments or absent write authority and preserves a linked directory", async () => {
  using scratch = project();
  using outside = project();
  const invalid = {
    method: APPLY.method,
    params: { ...APPLY.params, arguments: { profile: "next-postgres", output: CANARY } },
  };
  const readOnly = await call(scratch.path, [invalid, APPLY], false);
  expect(readOnly.results[0]).toMatchObject({ structuredContent: { error: "invalid_profile" } });
  expect(readOnly.results[1]).toMatchObject({ structuredContent: { error: "unavailable" } });
  expect(readOnly.stdout + readOnly.stderr).not.toContain(CANARY);
  symlinkSync(outside.path, join(scratch.path, "pagaqr-installation"), "junction");
  expect((await call(scratch.path, [APPLY])).results[0]).toMatchObject({
    structuredContent: { error: "conflict" },
  });
  expect(existsSync(join(outside.path, "payment-routes.ts"))).toBe(false);
});

test("captures the installer tool surface in its own snapshot", async () => {
  using scratch = project();
  const { results } = await call(scratch.path, [TOOL_LIST], false);
  expect(results[0]).toMatchSnapshot();
});

test("renders a synthetic checkout through the generated mount", async () => {
  using scratch = project();
  await call(scratch.path, [APPLY]);
  const mount = readFileSync(join(scratch.path, "pagaqr-installation", "checkout-mount.tsx"), "utf8");
  using compiled = mkdtempDisposableSync(join(PACKAGE, "node_modules", ".pagaqr-mount-"));
  writeJson(join(compiled.path, "package.json"), { type: "module" });
  writeJson(join(compiled.path, "tsconfig.json"), {
    extends: join(ROOT, "tsconfig.base.json"),
    compilerOptions: { jsx: "react-jsx", noEmit: false, outDir: "dist" },
    include: ["checkout-mount.tsx"],
  });
  writeFileSync(join(compiled.path, "checkout-mount.tsx"), mount);
  const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
  const options = { cwd: compiled.path, encoding: "utf8" as const, windowsHide: true, timeout: 12_000 };
  const buildResult = spawnSync(process.execPath, [tsc, "-p", "tsconfig.json"], options);
  expect(buildResult.status, buildResult.stdout + buildResult.stderr).toBe(0);
  const script = [
    'import { createElement } from "react";',
    'import { renderToStaticMarkup } from "react-dom/server";',
    'import { createCheckoutMount } from "./dist/checkout-mount.js";',
    'const Mount = createCheckoutMount(({ value }) => createElement("span", null, value));',
    'process.stdout.write(renderToStaticMarkup(createElement(Mount, { value: "synthetic-checkout" })));',
  ].join("\n");
  const run = spawnSync(process.execPath, ["--input-type=module", "--eval", script], options);
  expect(run.status, run.stderr).toBe(0);
  expect(run.stdout).toBe("<span>synthetic-checkout</span>");
});

test("typechecks the generated Fetch bridge against the SDK entrypoints", () => {
  using scratch = project();
  expect(templateFor(scratch.path)()).toBe("prepared");
  using assembly = mkdtempDisposableSync(join(PACKAGE, "node_modules", ".pagaqr-routes-"));
  writeJson(join(assembly.path, "package.json"), { type: "module" });
  writeFileSync(
    join(assembly.path, "payment-routes.ts"),
    readFileSync(join(scratch.path, "pagaqr-installation", "payment-routes.ts")),
  );
  writeJson(join(assembly.path, "tsconfig.json"), {
    extends: join(ROOT, "tsconfig.base.json"),
    compilerOptions: {
      types: ["node"],
      paths: {
        "pagaqr/app": [join(ROOT, "packages/pagaqr/src/entry/app.ts")],
        "pagaqr/fetch": [join(ROOT, "packages/pagaqr/src/adapters/fetch/index.ts")],
      },
    },
    files: ["payment-routes.ts"],
  });
  const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
  const result = spawnSync(process.execPath, [tsc, "-p", "tsconfig.json"], {
    cwd: assembly.path,
    encoding: "utf8",
    windowsHide: true,
    timeout: 12_000,
  });
  expect(result.status, result.stdout + result.stderr).toBe(0);
});

test("checks workspace manifests against the catalogue without treating internal links as registry pins", () => {
  const workspace = parse(readFileSync(join(ROOT, "pnpm-workspace.yaml"), "utf8")) as { packages: string[] };
  const manifests = [
    "package.json",
    ...globSync(
      workspace.packages.map((pattern) => pattern + "/package.json"),
      { cwd: ROOT },
    ),
  ];
  expect(manifests.length).toBeGreaterThan(10);
  for (const file of manifests) {
    const manifest = JSON.parse(readFileSync(join(ROOT, file), "utf8")) as Record<string, unknown>;
    expect(usesCatalogue(manifest, false), file).toBe(true);
  }
});

test("binds locally and classifies invalid or missing project metadata without writing", () => {
  using scratch = project({ dependencies: [] });
  expect(templateFor(scratch.path)()).toBe("dependency_outside_catalogue");
  using empty = mkdtempDisposableSync(join(tmpdir(), "pagaqr-installer-fixture-"));
  expect(templateFor(empty.path)()).toBe("unavailable");
  expect(templateFor(join(empty.path, "missing"))()).toBe("unavailable");
  expect(templateFor(join(scratch.path, "package.json"))()).toBe("unavailable");
  expect(existsSync(join(scratch.path, "pagaqr-installation"))).toBe(false);
});

test("writes a fresh template and rejects a second local write", () => {
  using scratch = project();
  const apply = templateFor(scratch.path);
  expect(apply()).toBe("prepared");
  expect(apply()).toBe("conflict");
});

test("rejects a hard-linked project manifest and a replaced project directory", () => {
  using linked = mkdtempDisposableSync(join(tmpdir(), "pagaqr-installer-fixture-"));
  const local = join(linked.path, ".env.local");
  writeJson(local, { synthetic: CANARY });
  linkSync(local, join(linked.path, "package.json"));
  expect(templateFor(linked.path)()).toBe("unavailable");
  expect(existsSync(join(linked.path, "pagaqr-installation"))).toBe(false);

  using parent = mkdtempDisposableSync(join(tmpdir(), "pagaqr-installer-fixture-"));
  const live = join(parent.path, "project");
  using first = project();
  using second = project();
  renameSync(first.path, live);
  const apply = templateFor(live);
  renameSync(live, first.path);
  renameSync(second.path, live);
  try {
    expect(apply()).toBe("unavailable");
    expect(existsSync(join(live, "pagaqr-installation"))).toBe(false);
  } finally {
    renameSync(live, second.path);
  }
});
