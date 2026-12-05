import { mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { verifyReleaseSbom } from "../../tools/public-pack.js";

test("rejects missing or divergent transitive release components", () => {
  using folder = mkdtempDisposableSync(join(tmpdir(), "pagaqr-sbom-test-"));
  const file = join(folder.path, "sbom.json");
  const identity = { group: "@pagaqr", name: "check", version: "0.0.0" };
  const expected = { name: "@pagaqr/check", version: "0.0.0", dependencies: { direct: "catalog:" } };
  const direct = {
    name: "direct",
    version: "1.2.3",
    resolved: "https://registry.npmjs.org/direct/-/direct-1.2.3.tgz",
  };
  const child = {
    name: "transitive",
    version: "7.0.0",
    resolved: "https://registry.npmjs.org/transitive/-/transitive-7.0.0.tgz",
  };
  const locked = [direct, child].map(({ name, version, resolved }) => ({
    name,
    version,
    origin: resolved,
    source: "distribution" as const,
  }));
  const component = ({ name, version, resolved }: typeof child) => ({
    name,
    version,
    externalReferences: [{ type: "distribution", url: resolved }],
  });
  const header = { bomFormat: "CycloneDX", specVersion: "1.6", metadata: { component: identity } };
  const validate = (components: ReturnType<typeof component>[]) => {
    writeFileSync(file, JSON.stringify({ ...header, components }));
    return verifyReleaseSbom(file, expected, locked);
  };
  expect(() => validate([component(direct), component(child)])).not.toThrow();
  expect(() => validate([component(direct)])).toThrow(
    "Missing or divergent locked component: transitive@7.0.0",
  );
  expect(() => validate([component(direct), component({ ...child, version: "7.0.1" })])).toThrow(
    "Missing or divergent locked component: transitive@7.0.0",
  );
  expect(() =>
    validate([component(direct), component({ ...child, resolved: "https://example.test/foreign.tgz" })]),
  ).toThrow("Missing or divergent locked component: transitive@7.0.0");
});
