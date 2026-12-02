// Perfiles de ejecución del testing: cuántos workers usa cada batería.
// TEST_PROFILE elige el perfil; sin ella, `ligero`, porque en este proyecto
// varios agentes comparten la máquina. VITEST_MAX_WORKERS gana a todo.
// La tabla documentada vive en test/execution-profiles.md.

export const PROFILES = ["rapido", "eficiente", "ligero"] as const;
export type Profile = (typeof PROFILES)[number];

export const BATTERIES = [
  "repo",
  "unit",
  "types",
  "integration",
  "arch",
  "e2e",
  "check-pey-mock",
  "check-pey-contract",
  "check-pey-types",
  "check-verification",
  "check-mutants",
  "pey-capture",
  "pey-capture-offline",
  "repo-docker",
  "repo-ci-tarball",
  "postgres",
  "mysql",
  "mongodb",
  "dynamodb",
  "mcp",
] as const;
export type Battery = (typeof BATTERIES)[number];

export const WORKERS: Record<Battery, Record<Profile, number>> = {
  repo: { rapido: 4, eficiente: 2, ligero: 1 },
  unit: { rapido: 8, eficiente: 4, ligero: 2 },
  types: { rapido: 2, eficiente: 1, ligero: 1 },
  integration: { rapido: 4, eficiente: 2, ligero: 1 },
  arch: { rapido: 2, eficiente: 1, ligero: 1 },
  e2e: { rapido: 4, eficiente: 2, ligero: 1 },
  "check-pey-mock": { rapido: 4, eficiente: 2, ligero: 1 },
  "check-pey-contract": { rapido: 4, eficiente: 2, ligero: 1 },
  "check-pey-types": { rapido: 2, eficiente: 1, ligero: 1 },
  "check-verification": { rapido: 4, eficiente: 2, ligero: 1 },
  "check-mutants": { rapido: 1, eficiente: 1, ligero: 1 },
  "pey-capture": { rapido: 1, eficiente: 1, ligero: 1 },
  "pey-capture-offline": { rapido: 1, eficiente: 1, ligero: 1 },
  "repo-docker": { rapido: 1, eficiente: 1, ligero: 1 },
  "repo-ci-tarball": { rapido: 1, eficiente: 1, ligero: 1 },
  postgres: { rapido: 2, eficiente: 2, ligero: 1 },
  mysql: { rapido: 1, eficiente: 1, ligero: 1 },
  mongodb: { rapido: 1, eficiente: 1, ligero: 1 },
  dynamodb: { rapido: 1, eficiente: 1, ligero: 1 },
  mcp: { rapido: 1, eficiente: 1, ligero: 1 },
};

type Env = Record<string, string | undefined>;

export function resolveProfile(env: Env): Profile {
  const requested = env["TEST_PROFILE"];
  if (requested === undefined || requested === "") return "ligero";
  if ((PROFILES as readonly string[]).includes(requested)) return requested as Profile;
  throw new Error(`TEST_PROFILE="${requested}" no existe. Valen: ${PROFILES.join(", ")}`);
}

function cap(wanted: number, cpus: number): number {
  return Math.max(1, Math.min(wanted, cpus - 1));
}

function parseOverride(env: Env): number | undefined {
  const override = env["VITEST_MAX_WORKERS"];
  if (override === undefined || override === "") return undefined;
  const value = Number(override);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`VITEST_MAX_WORKERS="${override}" debe ser un entero mayor o igual a 1`);
  }
  return value;
}

export function workersFor(battery: Battery, env: Env, cpus: number): number {
  // The profile is validated first, so an invalid name fails even with an override.
  const profile = resolveProfile(env);
  const wanted = parseOverride(env) ?? WORKERS[battery][profile];
  return cap(wanted, cpus);
}

/**
 * Vitest reads VITEST_MAX_WORKERS by itself after loading the config; the
 * config hands it this capped value so the override never exceeds the machine.
 */
export function runnerOverride(env: Env, cpus: number): string | undefined {
  resolveProfile(env);
  const override = parseOverride(env);
  return override === undefined ? undefined : String(cap(override, cpus));
}
