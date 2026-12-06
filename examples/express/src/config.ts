// Reads the store's configuration from the environment, with the same names as the Next demo. It fails at boot, naming
// only the variable, never its value.

export interface StoreConfig {
  readonly environment: "production" | "test";
  readonly peyBaseUrl: string;
  readonly peyApiKey: string;
  readonly peyApiKeyId: string;
  readonly bankAccountId: string;
  readonly approvedClabe: string;
  readonly webhookSecrets: readonly string[];
  readonly phoneKeySecret: string;
  readonly storeOrigin: string;
  readonly cronSecret: string;
  readonly port: number;
}

const OFFICIAL_PEY = "https://api.pey.mx";

export function readConfig(env: NodeJS.ProcessEnv): StoreConfig {
  const read = (name: string, valid: (value: string) => boolean): string => {
    const value = env[name];
    if (value === undefined || !valid(value)) throw new Error(`Missing or invalid ${name}`);
    return value;
  };
  const filled = (value: string) => value.length > 0;
  const longSecret = (value: string) => Buffer.byteLength(value) >= 32;
  const environment = read("PAGAQR_ENVIRONMENT", (v) => v === "production" || v === "test") as
    "production" | "test";
  const production = environment === "production";
  const origin = read("PAGAQR_STORE_ORIGIN", (v) => {
    try {
      const url = new URL(v);
      return url.origin === v && (url.protocol === "https:" || (!production && url.protocol === "http:"));
    } catch {
      return false;
    }
  });
  return {
    environment,
    peyBaseUrl: read("PEY_BASE_URL", (v) => (production ? v === OFFICIAL_PEY : /^https?:\/\//.test(v))),
    peyApiKey: read("PEY_API_KEY", filled),
    peyApiKeyId: read("PEY_API_KEY_ID", filled),
    bankAccountId: read("PEY_BANK_ACCOUNT_ID", filled),
    approvedClabe: read("PEY_APPROVED_CLABE", (v) => /^\d{18}$/.test(v)),
    webhookSecrets: read("PEY_WEBHOOK_SECRETS", (v) =>
      v.split(",").every((s) => /^whsec_[A-Za-z0-9+/]+=*$/.test(s.trim())),
    )
      .split(",")
      .map((s) => s.trim()),
    phoneKeySecret: read("PAGAQR_PHONE_KEY_SECRET", longSecret),
    storeOrigin: origin,
    cronSecret: read("CRON_SECRET", longSecret),
    port: Number(env["PORT"] ?? 3000),
  };
}
