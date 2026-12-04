import type { DecisionProfile } from "./decision.js";

// The configuration of the SDK is checked as plain values before the store starts: in
// production, nothing that only makes sense in a test (a simulator URL, a test secret, a
// test CLABE) is accepted, and every violation is reported at once.

/** What a gateway adapter knows about its provider; the core never names a provider. */
export interface GatewayProfile extends DecisionProfile {
  readonly officialBaseUrl: string;
  readonly testClabes: readonly string[];
  readonly testWebhookSecrets: readonly string[];
  /** Identifies a known test secret without exposing or storing its original value. */
  readonly isTestWebhookSecret?: (secret: string) => boolean;
}

export interface PagaqrConfig {
  readonly environment: "production" | "test";
  readonly gatewayBaseUrl: string;
  readonly webhookSecrets: readonly string[];
  readonly bankAccountId: string;
  readonly clabe?: string;
  readonly approvedClabe?: string;
  readonly pushExpirationSeconds: number;
  readonly qrExpirationSeconds: number;
}

export type ConfigViolationCode =
  | "unknown_key"
  | "invalid_environment"
  | "no_webhook_secret"
  | "invalid_webhook_secret"
  | "test_secret_in_production"
  | "unofficial_gateway_url"
  | "missing_bank_account"
  | "invalid_clabe"
  | "clabe_not_approved"
  | "test_clabe_in_production"
  | "expiration_too_short";

export interface ConfigViolation {
  readonly code: ConfigViolationCode;
  readonly key?: string;
}

export type ConfigResult =
  | { readonly ok: true; readonly value: PagaqrConfig }
  | { readonly ok: false; readonly violations: readonly ConfigViolation[] };

const KNOWN_KEYS: ReadonlySet<string> = new Set([
  "environment",
  "gatewayBaseUrl",
  "webhookSecrets",
  "bankAccountId",
  "clabe",
  "approvedClabe",
  "pushExpirationSeconds",
  "qrExpirationSeconds",
]);

type Check = (config: Readonly<Record<string, unknown>>, profile: GatewayProfile) => ConfigViolation[];

const CHECKS: readonly Check[] = [
  // There is no flag to skip a control: a key the SDK does not know is refused, not ignored.
  (config) =>
    Object.keys(config)
      .filter((key) => !KNOWN_KEYS.has(key))
      .map((key) => ({ code: "unknown_key", key })),
  // Production or test, exactly: an environment the SDK does not know must not skip production checks.
  (config) =>
    config["environment"] === "production" || config["environment"] === "test"
      ? []
      : [{ code: "invalid_environment", key: "environment" }],
  // At least one Standard Webhooks secret: "whsec_" and the base64 of 24 to 64 bytes.
  (config) => {
    const value = config["webhookSecrets"];
    if (!Array.isArray(value) || value.length === 0)
      return [{ code: "no_webhook_secret", key: "webhookSecrets" }];
    return value.some((secret) => typeof secret !== "string" || !isWebhookSecret(secret))
      ? [{ code: "invalid_webhook_secret", key: "webhookSecrets" }]
      : [];
  },
  // In production, no secret the provider publishes for tests.
  (config, profile) =>
    isProduction(config) &&
    stringList(config["webhookSecrets"]).some(
      (s) => profile.testWebhookSecrets.includes(s) || profile.isTestWebhookSecret?.(s) === true,
    )
      ? [{ code: "test_secret_in_production", key: "webhookSecrets" }]
      : [],
  // In production, the gateway's official URL exactly: never a simulator or a look-alike.
  (config, profile) =>
    isProduction(config) && config["gatewayBaseUrl"] !== profile.officialBaseUrl
      ? [{ code: "unofficial_gateway_url", key: "gatewayBaseUrl" }]
      : [],
  // The bank account the payments must reach is explicit, in every environment.
  (config) => {
    const id = config["bankAccountId"];
    return typeof id === "string" && id.trim() !== ""
      ? []
      : [{ code: "missing_bank_account", key: "bankAccountId" }];
  },
  // In production, the full CLABE: valid, never one the provider publishes for tests, and the approved one.
  (config, profile) => {
    if (!isProduction(config)) return [];
    const clabe = config["clabe"];
    if (typeof clabe !== "string" || !isValidClabe(clabe)) return [{ code: "invalid_clabe", key: "clabe" }];
    if (profile.testClabes.includes(clabe)) return [{ code: "test_clabe_in_production", key: "clabe" }];
    return clabe === config["approvedClabe"] ? [] : [{ code: "clabe_not_approved", key: "clabe" }];
  },
  // Every charge expires, after at least 360 seconds (the minimum the gateway accepts for push).
  (config) =>
    ["pushExpirationSeconds", "qrExpirationSeconds"]
      .filter((key) => {
        const seconds = config[key];
        return !(
          typeof seconds === "number" &&
          Number.isInteger(seconds) &&
          seconds >= MIN_EXPIRATION_SECONDS
        );
      })
      .map((key) => ({ code: "expiration_too_short", key })),
];

const MIN_EXPIRATION_SECONDS = 360;

/** 18 digits whose last one is the Banxico check digit: weights 3, 7, 1 over the first 17, modulo 10. */
function isValidClabe(clabe: string): boolean {
  if (!/^\d{18}$/.test(clabe)) return false;
  const weights = [3, 7, 1];
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += (Number(clabe[i]) * (weights[i % 3] ?? 0)) % 10;
  return (10 - (sum % 10)) % 10 === Number(clabe[17]);
}

const isProduction = (config: Readonly<Record<string, unknown>>) => config["environment"] === "production";

function stringList(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/** The byte length is computed from the base64 text: the core has no Buffer and no atob. */
function isWebhookSecret(secret: string): boolean {
  if (!secret.startsWith("whsec_")) return false;
  const encoded = secret.slice("whsec_".length);
  if (encoded === "" || !BASE64.test(encoded)) return false;
  const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
  const bytes = (encoded.length / 4) * 3 - padding;
  return bytes >= 24 && bytes <= 64;
}

/** Validates the configuration against the environment and the gateway profile, reporting every violation. */
export function validateConfig(
  config: Readonly<Record<string, unknown>>,
  profile: GatewayProfile,
): ConfigResult {
  const violations = CHECKS.flatMap((check) => check(config, profile));
  if (violations.length > 0) return { ok: false, violations };
  return { ok: true, value: config as unknown as PagaqrConfig };
}
