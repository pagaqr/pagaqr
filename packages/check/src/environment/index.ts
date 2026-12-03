/**
 * Whether the environment a build or a pipeline runs in holds credentials for the real pey outside
 * production. The CI and a Vercel preview may only reach the simulator; a real key there leaks to
 * everyone who can push a branch.
 */

export type EnvironmentContext = "ci" | "vercel-preview" | "vercel-development" | "vercel-unknown";

export type EnvironmentInspection =
  | { readonly applies: false; readonly ok: true }
  | { readonly applies: true; readonly ok: true; readonly context: EnvironmentContext }
  | {
      readonly applies: true;
      readonly ok: false;
      readonly context: EnvironmentContext;
      readonly code: "real_pey_credentials_outside_production";
      /** The names of the variables involved, never their values. */
      readonly variables: readonly string[];
    };

const TRUE_VALUES = new Set(["true", "1", "yes"]);

/**
 * On Vercel (`VERCEL=1`), its own environment decides: production is the one place for real credentials,
 * and a build without `VERCEL_ENV` exposed counts as outside production, so it fails closed. Anywhere
 * else a CI decides, whatever `VERCEL_ENV` it happens to carry.
 */
function contextOf(env: NodeJS.ProcessEnv): EnvironmentContext | undefined {
  if (env["VERCEL"] === "1") {
    const vercel = env["VERCEL_ENV"];
    if (vercel === "production") return undefined;
    if (vercel === "preview") return "vercel-preview";
    if (vercel === "development") return "vercel-development";
    return "vercel-unknown";
  }
  return TRUE_VALUES.has((env["CI"] ?? "").toLowerCase()) ? "ci" : undefined;
}

/** Loopback only: the simulator listens there, and nothing else is the simulator. */
function isLoopback(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  const host = url.hostname;
  if (host === "localhost" || host === "[::1]") return true;
  const octets = host.split(".");
  return (
    octets.length === 4 &&
    octets[0] === "127" &&
    octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255)
  );
}

export function inspectPeyEnvironment(env: NodeJS.ProcessEnv): EnvironmentInspection {
  const context = contextOf(env);
  if (context === undefined) return { applies: false, ok: true };
  const key = env["PEY_API_KEY"];
  if (key === undefined || key === "") return { applies: true, ok: true, context };
  const baseUrl = env["PEY_BASE_URL"];
  // Without a loopback base URL, nothing says the key belongs to the simulator: it is treated as real.
  if (baseUrl !== undefined && baseUrl !== "" && isLoopback(baseUrl))
    return { applies: true, ok: true, context };
  return {
    applies: true,
    ok: false,
    context,
    code: "real_pey_credentials_outside_production",
    variables: baseUrl === undefined || baseUrl === "" ? ["PEY_API_KEY"] : ["PEY_API_KEY", "PEY_BASE_URL"],
  };
}
