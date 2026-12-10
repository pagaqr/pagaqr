import "server-only";
import { databaseProfile } from "../store/database-profile.ts";
import { isDeliveryTerms } from "../store/store-terms.ts";

/** The only base URL a production store may send charges to. */
export const PEY_OFFICIAL_BASE_URL = "https://api.pey.mx";

export interface PaymentConfig {
  readonly databaseUrl: string;
  readonly databaseRoleRequired?: boolean;
  readonly environment: "production" | "test";
  readonly peyBaseUrl: string;
  readonly peyApiKey: string;
  readonly peyApiKeyId: string;
  readonly bankAccountId: string;
  readonly approvedClabe: string;
  readonly webhookSecrets: readonly string[];
  readonly phoneKeySecret: string;
  readonly storeOrigin: string;
  readonly merchantName: string;
  readonly cronSecret: string;
}

export type PaymentConfigResult =
  | { readonly ok: true; readonly config: PaymentConfig }
  | { readonly ok: false; readonly problems: readonly string[] };

type Env = Readonly<Record<string, string | undefined>>;

const MIN_SECRET_BYTES = 32;
const bytes = (value: string) => new TextEncoder().encode(value).byteLength;

function url(value: string, protocols: readonly string[]): URL | undefined {
  try {
    const parsed = new URL(value);
    return protocols.includes(parsed.protocol) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

const isOrigin = (value: string) => {
  const parsed = url(value, ["http:", "https:"]);
  return parsed !== undefined && parsed.origin === value;
};

/**
 * Reads the payment settings from the environment. Each problem names its variable and never its value, so the
 * message can be logged as it is.
 */
export function parsePaymentConfig(env: Env): PaymentConfigResult {
  const problems: string[] = [];
  const read = (name: string, valid: (value: string) => boolean): string => {
    const value = env[name];
    if (value === undefined || value === "") problems.push(`${name}: missing`);
    else if (!valid(value)) problems.push(`${name}: invalid`);
    return value ?? "";
  };
  const filled = (value: string) => value.trim() !== "";
  const secret = (value: string) => bytes(value) >= MIN_SECRET_BYTES;

  const environment = read("PAGAQR_ENVIRONMENT", (v) => v === "production" || v === "test");
  const production = environment === "production";
  const database = databaseProfile(env["DATABASE_URL"] ?? "", env);
  const databaseUrl = read("DATABASE_URL", () => database !== undefined);
  const peyBaseUrl = read("PEY_BASE_URL", (v) =>
    production ? v === PEY_OFFICIAL_BASE_URL : url(v, ["http:", "https:"]) !== undefined,
  );
  const peyApiKey = read("PEY_API_KEY", filled);
  const peyApiKeyId = read("PEY_API_KEY_ID", filled);
  const bankAccountId = read("PEY_BANK_ACCOUNT_ID", filled);
  const approvedClabe = read("PEY_APPROVED_CLABE", (v) => /^\d{18}$/.test(v));
  const webhookSecrets = read("PEY_WEBHOOK_SECRETS", (v) => {
    const list = v.split(",").map((s) => s.trim());
    return list.every((s) => /^whsec_[A-Za-z0-9+/]+=*$/.test(s));
  });
  const phoneKeySecret = read("PAGAQR_PHONE_KEY_SECRET", secret);
  const storeOrigin = read(
    "PAGAQR_STORE_ORIGIN",
    (v) => isOrigin(v) && (!production || v.startsWith("https:")),
  );
  const merchantName = read("PAGAQR_MERCHANT_NAME", (v) => filled(v) && v.trim().length <= 120);
  // The terms themselves are read where they are shown; here the operator learns by name that they are missing.
  if (production) read("PAGAQR_DELIVERY_TERMS", isDeliveryTerms);
  // CRON_SECRET is the name Vercel Cron and other schedulers send as the Bearer token.
  const cronSecret = read("CRON_SECRET", secret);

  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    config: {
      databaseUrl,
      databaseRoleRequired: database?.preparedRoleRequired === true,
      environment: production ? "production" : "test",
      peyBaseUrl,
      peyApiKey,
      peyApiKeyId,
      bankAccountId,
      approvedClabe,
      webhookSecrets: webhookSecrets.split(",").map((s) => s.trim()),
      phoneKeySecret,
      storeOrigin,
      merchantName: merchantName.trim(),
      cronSecret,
    },
  };
}
