import "server-only";

type Env = Readonly<Record<string, string | undefined>>;

const LOCAL = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const TLS_OPTIONS = new Set(["sslmode", "channel_binding"]);

export interface DatabaseProfile {
  readonly url: string;
  readonly preparedRoleRequired: boolean;
}

export function databaseProfile(value: string, env: Env): DatabaseProfile | undefined {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return undefined;
  }
  if (
    !["postgres:", "postgresql:"].includes(parsed.protocol) ||
    !parsed.username ||
    !parsed.hostname ||
    parsed.pathname.length < 2 ||
    parsed.hash !== ""
  )
    return undefined;
  for (const key of parsed.searchParams.keys()) {
    if (!TLS_OPTIONS.has(key) || parsed.searchParams.getAll(key).length !== 1) return undefined;
  }
  const deployed =
    env["VERCEL_ENV"] === "production" ||
    env["VERCEL_ENV"] === "preview" ||
    env["PAGAQR_ENVIRONMENT"] === "production";
  const localTest =
    LOCAL.has(parsed.hostname) && /^\/pagaqr_(?:test|demo|http)(?:[_\w-]*)$/.test(parsed.pathname);
  const preparedRoleRequired = deployed || !localTest;
  if (
    preparedRoleRequired &&
    (parsed.searchParams.get("sslmode") !== "verify-full" || env["NODE_TLS_REJECT_UNAUTHORIZED"] === "0")
  ) {
    return undefined;
  }
  return { url: value, preparedRoleRequired };
}
