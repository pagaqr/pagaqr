import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

interface Manifest {
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
}

type Catalogue = Readonly<Record<string, string | null>>;
type State = "active" | "review-needed" | "unverified" | "unapproved" | "blocked";

interface Review {
  readonly name: string;
  readonly repository: string | null;
  readonly state: State;
  readonly lastPush?: string;
}

interface Maintenance {
  readonly full_name?: string;
  readonly archived?: boolean;
  readonly disabled?: boolean;
  readonly pushed_at?: string;
}

const repositoryName = /^[a-z\d._-]+\/[a-z\d._-]+$/i;
const yearMs = 365 * 24 * 60 * 60 * 1000;

export function directRuntimeDependencies(manifests: readonly Manifest[]): string[] {
  const names = new Set<string>();
  for (const manifest of manifests) {
    for (const group of [manifest.dependencies, manifest.optionalDependencies, manifest.peerDependencies]) {
      for (const [name, specifier] of Object.entries(group ?? {})) {
        if (!specifier.startsWith("workspace:")) names.add(name);
      }
    }
  }
  return [...names].sort();
}

export async function reviewMaintenance(
  names: readonly string[],
  catalogue: Catalogue,
  query: (repository: string) => Promise<Maintenance>,
  observedAt: Date,
): Promise<Review[]> {
  const requests = new Map<string, Promise<Maintenance>>();
  return Promise.all(
    names.map(async (name): Promise<Review> => {
      const repository = Object.hasOwn(catalogue, name) ? catalogue[name] : undefined;
      if (repository === undefined || (repository !== null && !repositoryName.test(repository))) {
        return { name, repository: null, state: "unapproved" };
      }
      if (repository === null) return { name, repository, state: "unverified" };
      const request = requests.get(repository) ?? query(repository);
      requests.set(repository, request);
      try {
        const metadata = await request;
        if (
          metadata.full_name?.toLowerCase() !== repository.toLowerCase() ||
          typeof metadata.archived !== "boolean" ||
          typeof metadata.disabled !== "boolean"
        ) {
          return { name, repository, state: "unverified" };
        }
        if (metadata.archived || metadata.disabled) return { name, repository, state: "blocked" };
        const lastPush = metadata.pushed_at;
        const elapsed = lastPush ? observedAt.getTime() - Date.parse(lastPush) : NaN;
        if (!lastPush || !Number.isFinite(elapsed) || elapsed < 0)
          return { name, repository, state: "unverified" };
        return { name, repository, lastPush, state: elapsed > yearMs ? "review-needed" : "active" };
      } catch {
        return { name, repository, state: "unverified" };
      }
    }),
  );
}

async function readMaintenance(repository: string): Promise<Maintenance> {
  const token = process.env["GH_TOKEN"];
  const response = await fetch("https://api.github.com/repos/" + repository, {
    headers: {
      accept: "application/vnd.github+json",
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("Repository metadata is unavailable");
  return (await response.json()) as Maintenance;
}

async function main(destination: string | undefined): Promise<void> {
  if (!destination) throw new Error("A maintenance report path is required");
  const root = fileURLToPath(new URL("../", import.meta.url));
  const manifests = ["apps", "packages"].flatMap((group) =>
    readdirSync(join(root, group), { withFileTypes: true }).flatMap((item) => {
      const path = join(root, group, item.name, "package.json");
      return item.isDirectory() && existsSync(path)
        ? [JSON.parse(readFileSync(path, "utf8")) as Manifest]
        : [];
    }),
  );
  const names = directRuntimeDependencies(manifests);
  if (!names.length) throw new Error("No runtime dependencies were found");
  const observedAt = new Date();
  const catalogue = JSON.parse(
    readFileSync(join(root, "tools/dependency-upstreams.json"), "utf8"),
  ) as Catalogue;
  const dependencies = await reviewMaintenance(names, catalogue, readMaintenance, observedAt);
  const denied = dependencies.some(({ state }) => state === "unapproved" || state === "blocked");
  const report = {
    observedAt: observedAt.toISOString(),
    lockfileSha256: createHash("sha256")
      .update(readFileSync(join(root, "pnpm-lock.yaml")))
      .digest("hex"),
    scope: "direct runtime and peer dependencies of packages and apps",
    decision: denied ? "blocked" : "reviewed",
    dependencies,
  };
  writeFileSync(destination, JSON.stringify(report, null, 2) + "\n");
  if (denied) process.exitCode = 1;
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  void main(process.argv[2]).catch(() => {
    console.error("Could not write the dependency maintenance report");
    process.exitCode = 1;
  });
}
