const firstParty: Readonly<Record<string, string>> = {
  pagaqr: "0.8.0",
  "@pagaqr/postgres": "0.8.0",
  "@pagaqr/checkout-react": "0.8.0",
  "@pagaqr/check": "0.8.0",
  "@pagaqr/mcp": "0.8.0",
  "@pagaqr/express": "0.8.0",
  "@pagaqr/mysql": "0.8.0",
  "@pagaqr/mongodb": "0.8.0",
  "@pagaqr/dynamodb": "0.8.0",
};

export const catalogue = {
  published: [],
  preview: {
    profile: "next-postgres",
    status: "local_preparation",
    checkout: "ready",
    privacyNotice: "merchant_configuration_required",
    node: "26.14.0",
    dependencies: {
      next: "16.5.0",
      react: "19.3.1",
      "react-dom": "19.3.1",
      pg: "8.23.1",
      "server-only": "0.0.1",
    },
    devDependencies: {
      typescript: "6.0.3",
      vitest: "5.1.2",
      "@pagaqr/check": firstParty["@pagaqr/check"],
      "@types/node": "26.6.11",
      "@types/pg": "8.23.1",
      "@types/react": "19.3.3",
      "@types/react-dom": "19.3.0",
    },
    workspace: {
      pagaqr: firstParty["pagaqr"],
      "@pagaqr/postgres": firstParty["@pagaqr/postgres"],
      "@pagaqr/checkout-react": firstParty["@pagaqr/checkout-react"],
    },
  },
  firstParty,
} as const;

const SECTIONS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];

function paymentName(name: string): boolean {
  return name.toLowerCase().includes("pagaqr");
}

function aliasDestination(spec: unknown): string | undefined {
  if (typeof spec !== "string") return undefined;
  const npmAlias = /^npm:((?:@[^/@]+\/)?[^@]+)(?:@|$)/.exec(spec)?.[1];
  return npmAlias ?? /^workspace:((?:@[^/@]+\/)?[^@]+)@/.exec(spec)?.[1];
}

export function usesCatalogue(manifest: Record<string, unknown>, requireExactVersions = true): boolean {
  for (const section of SECTIONS) {
    const group = manifest[section];
    if (group === undefined) continue;
    if (group === null || typeof group !== "object" || Array.isArray(group)) return false;
    for (const [name, spec] of Object.entries(group as Record<string, unknown>)) {
      const alias = aliasDestination(spec);
      if (!paymentName(name) && !(alias && paymentName(alias))) continue;
      const pin = firstParty[name];
      if (pin === undefined || alias !== undefined) return false;
      if (requireExactVersions && spec !== pin && spec !== "workspace:" + pin) return false;
    }
  }
  for (const bundles of [manifest["bundleDependencies"], manifest["bundledDependencies"]]) {
    if (
      Array.isArray(bundles) &&
      bundles.some(
        (name: unknown) => typeof name === "string" && paymentName(name) && !Object.hasOwn(firstParty, name),
      )
    )
      return false;
  }
  return true;
}
