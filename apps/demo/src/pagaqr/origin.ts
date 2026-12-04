import "server-only";

type Env = Readonly<Record<string, string | undefined>>;

const deployed = (env: Env) =>
  env["VERCEL_ENV"] === "production" ||
  env["VERCEL_ENV"] === "preview" ||
  env["PAGAQR_ENVIRONMENT"] === "production";

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** The deployment selects the public origin. Forwarded request headers carry no authority here. */
export function configuredStoreOrigin(env: Env = process.env): string | undefined {
  const value = env["PAGAQR_STORE_ORIGIN"];
  if (value !== undefined) {
    try {
      const url = new URL(value);
      if (url.origin === value && (url.protocol === "https:" || (!deployed(env) && url.protocol === "http:")))
        return value;
    } catch {
      return undefined;
    }
    return undefined;
  }
  if (!deployed(env)) return undefined;
  const vercelHost =
    env["VERCEL_ENV"] === "preview" ? env["VERCEL_URL"] : env["VERCEL_PROJECT_PRODUCTION_URL"];
  return vercelHost && /^[a-z0-9][a-z0-9-]*\.vercel\.app$/i.test(vercelHost)
    ? "https://" + vercelHost
    : undefined;
}

export function publicStoreOrigin(request: Request, env: Env = process.env): string | undefined {
  const origin = configuredStoreOrigin(env);
  if (origin !== undefined || env["PAGAQR_STORE_ORIGIN"] !== undefined || deployed(env)) {
    return origin;
  }
  const url = new URL(request.url);
  return url.protocol === "http:" && LOOPBACK.has(url.hostname) ? url.origin : undefined;
}
