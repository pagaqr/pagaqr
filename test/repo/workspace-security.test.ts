import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, test } from "vitest";
import { parse, parseAllDocuments } from "yaml";

const ROOT = join(import.meta.dirname, "..", "..");
const SECTIONS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"] as const;
type Section = (typeof SECTIONS)[number];
type Manifest = Partial<Record<Section, Record<string, string>>> & {
  bundleDependencies?: string[] | boolean;
  bundledDependencies?: string[] | boolean;
};
const PROVIDERS =
  /(?:^|[/@._-])(?:payments?|billing-sdk|pey|stripe|paypal|mercado-?pago|conekta|openpay|adyen|square|braintree|mollie|paddle|razorpay|2checkout|payu|paystack|flutterwave|cashfree|dlocal|recurly|chargebee|checkout\.com)(?:$|[/@._-])/i;

function paymentName(name: string): boolean {
  return name.toLowerCase().includes("pagaqr") || PROVIDERS.test(name);
}

function outsideWorkspace(
  manifest: Manifest,
  allowed: ReadonlySet<string>,
  resolveCatalog: (name: string, spec: string) => string = (_name, spec) => spec,
): string[] {
  const violations: string[] = [];
  for (const section of SECTIONS) {
    for (const [name, raw] of Object.entries(manifest[section] ?? {})) {
      const spec = resolveCatalog(name, raw);
      const alias = /^npm:((?:@[^/@]+\/)?[^@]+)(?:@|$)/.exec(spec)?.[1];
      for (const target of new Set(alias ? [name, alias] : [name])) {
        if (paymentName(target) && !allowed.has(target)) violations.push(section + ": " + target);
      }
    }
  }
  for (const names of [manifest.bundleDependencies, manifest.bundledDependencies]) {
    if (!Array.isArray(names)) continue;
    for (const name of names) if (paymentName(name) && !allowed.has(name)) violations.push("bundle: " + name);
  }
  return violations;
}

test("pins both supply-chain settings in the workspace", () => {
  const settings = parse(readFileSync(join(ROOT, "pnpm-workspace.yaml"), "utf8")) as Record<string, unknown>;
  expect(settings["minimumReleaseAge"]).toBe(1440);
  expect(settings["strictDepBuilds"]).toBe(true);
  expect(settings["dangerouslyAllowAllBuilds"]).toBeUndefined();
  const exclusions = settings["minimumReleaseAgeExclude"] ?? [];
  expect(exclusions).toEqual(expect.any(Array));
  if (!Array.isArray(exclusions)) throw new Error("Expected an array of release-age exclusions");
  for (const exclusion of exclusions as unknown[]) {
    expect(exclusion).toMatch(/^(?:@[\w.-]+\/)?[\w.-]+@(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  }
});

test("allows payment dependencies only from real workspace packages", () => {
  const members = JSON.parse(
    execSync("pnpm -r ls --depth -1 --json", {
      cwd: ROOT,
      encoding: "utf8",
      windowsHide: true,
    }),
  ) as { name: string; path: string }[];
  expect(members.length).toBeGreaterThan(1);
  const ownNames = new Set(members.map(({ name }) => name));
  expect(ownNames).toContain("pagaqr");
  expect(ownNames).toContain("pagaqr-monorepo");
  const settings = parse(readFileSync(join(ROOT, "pnpm-workspace.yaml"), "utf8")) as {
    catalog?: Record<string, string>;
    catalogs?: Record<string, Record<string, string>>;
  };
  function resolveCatalog(name: string, spec: string): string {
    if (!spec.startsWith("catalog:")) return spec;
    const catalog = spec.slice("catalog:".length);
    return (catalog ? settings.catalogs?.[catalog] : settings.catalog)?.[name] ?? spec;
  }
  const violations = members.flatMap(({ path }) => {
    const file = join(path, "package.json");
    const manifest = JSON.parse(readFileSync(file, "utf8")) as Manifest;
    return outsideWorkspace(manifest, ownNames, resolveCatalog).map(
      (violation) => relative(ROOT, file) + ": " + violation,
    );
  });
  expect(violations).toEqual([]);
});

test("recognizes payment packages in every dependency section and through npm aliases", () => {
  const own = new Set(["pagaqr", "@pagaqr/postgres"]);
  expect(
    outsideWorkspace({ dependencies: { pagaqr: "workspace:*", "@pagaqr/postgres": "workspace:*" } }, own),
  ).toEqual([]);
  expect(
    outsideWorkspace(
      {
        dependencies: { "imported-pagaqr-fork": "1.0.0" },
        devDependencies: { "payment-client": "npm:@paypal/paypal-js@1.0.0" },
        optionalDependencies: { stripe: "1.0.0" },
        peerDependencies: { "checkout-box": "npm:@adyen/adyen-web@1.0.0" },
        bundledDependencies: ["mercadopago"],
      },
      own,
    ),
  ).toEqual([
    "dependencies: imported-pagaqr-fork",
    "devDependencies: payment-client",
    "devDependencies: @paypal/paypal-js",
    "optionalDependencies: stripe",
    "peerDependencies: @adyen/adyen-web",
    "bundle: mercadopago",
  ]);
});

test("resolves the Markdown math renderer to a patched version", () => {
  const lock = readFileSync(join(ROOT, "pnpm-lock.yaml"), "utf8");
  const versions = parseAllDocuments(lock).flatMap((doc) => {
    const { snapshots } = doc.toJSON() as { snapshots?: Record<string, unknown> };
    return Object.keys(snapshots ?? {}).filter((key) => key.startsWith("katex@"));
  });
  expect(versions.length).toBeGreaterThan(0);
  for (const entry of versions) {
    const [major = 0, minor = 0, patch = 0] = entry.slice("katex@".length).split(".").map(Number);
    expect([major, minor, patch].every(Number.isInteger), entry).toBe(true);
    expect(major > 0 || minor > 18 || (minor === 18 && patch >= 2), entry).toBe(true);
  }
});
