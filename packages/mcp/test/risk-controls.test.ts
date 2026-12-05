import {
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { catalogue } from "../src/catalogue.js";
import { diagnoseInstallation } from "../src/diagnose.js";
import { bindTemplate, TEMPLATE_DIRECTORY } from "../src/template.js";
import { canonicalWebhookUrl } from "../src/webhook.js";

// Supply only the snapshot normally produced at pack time. The installer and store files are real.
vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs")>();
  const readFileSync = (...args: Parameters<typeof fs.readFileSync>) =>
    args[0] instanceof URL && args[0].pathname.endsWith("/dist/next-postgres.json")
      ? JSON.stringify({ "package.json": '{"name":"fixture-store","private":true}' })
      : fs.readFileSync(...args);
  return { ...fs, readFileSync };
});

test("canonicalizes a public webhook endpoint and refuses noncanonical input", () => {
  expect(canonicalWebhookUrl("https://SHOP.example.test:443/api/pagaqr/notice")).toBe(
    "https://shop.example.test/api/pagaqr/notice",
  );
  for (const value of [
    "http://shop.example.test/api/pagaqr/notice",
    "https://localhost/api/pagaqr/notice",
    "https://shop.example.test/api/pagaqr/notice?test=1",
    "https://shop.example.test/api/pagaqr/notice#fragment",
  ])
    expect(canonicalWebhookUrl(value), value).toBeUndefined();
});

test("projects only package identity and installation status from diagnostic inputs", () => {
  using project = mkdtempDisposableSync(join(tmpdir(), "pagaqr-diagnostic-input-"));
  const root = realpathSync.native(project.path);
  const note = "fixture-untrusted-metadata-" + root.slice(-6);
  const manifest = { name: note, description: note, dependencies: { pagaqr: note, unrelated: note } };
  writeFileSync(join(root, "package.json"), JSON.stringify(manifest));
  const installed = join(root, "node_modules", "pagaqr");
  mkdirSync(installed, { recursive: true });
  writeFileSync(
    join(installed, "package.json"),
    JSON.stringify({ name: "pagaqr", version: "0.0.0", description: note }),
  );
  const result = diagnoseInstallation(root)();
  expect(result).toEqual({
    project: "found",
    packages: [{ name: "pagaqr", declaredIn: ["dependencies"], installed: "present" }],
  });
  expect(JSON.stringify(result)).not.toContain(note);
});

test("prepares the storefront only when dependencies match the catalogue", () => {
  using invalid = mkdtempDisposableSync(join(tmpdir(), "pagaqr-invalid-install-"));
  const invalidRoot = realpathSync.native(invalid.path);
  const manifestPath = join(invalidRoot, "package.json");
  const original = JSON.stringify({ dependencies: { "@pagaqr/fixture-unknown": "0.0.0" } });
  writeFileSync(manifestPath, original);
  expect(bindTemplate(invalidRoot)()).toBe("dependency_outside_catalogue");
  expect(readdirSync(invalidRoot)).toEqual(["package.json"]);
  expect(readFileSync(manifestPath, "utf8")).toBe(original);

  using valid = mkdtempDisposableSync(join(tmpdir(), "pagaqr-valid-install-"));
  const validRoot = realpathSync.native(valid.path);
  writeFileSync(
    join(validRoot, "package.json"),
    JSON.stringify({ dependencies: { pagaqr: catalogue.firstParty["pagaqr"] } }),
  );
  expect(bindTemplate(validRoot)()).toBe("prepared");
  expect(readFileSync(join(validRoot, TEMPLATE_DIRECTORY, "package.json"), "utf8")).toBe(
    '{"name":"fixture-store","private":true}',
  );
});
