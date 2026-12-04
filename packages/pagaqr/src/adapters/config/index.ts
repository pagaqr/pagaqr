import { validateConfig, type ConfigViolationCode, type GatewayProfile } from "../../core/config.js";
import type { PaymentGatewayPort } from "../../ports/outbound.js";

export interface StartupRuntime {
  readonly nodeVersion?: string;
  readonly edgeRuntime?: unknown;
}

export interface StartupValidationInput {
  readonly config: Readonly<Record<string, unknown>>;
  readonly profile: GatewayProfile;
  readonly apiKey: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly runtime: StartupRuntime;
  readonly gateway?: Pick<PaymentGatewayPort, "baseUrl">;
  readonly getBankAccount: PaymentGatewayPort["getBankAccount"];
  /** Told when test mode starts with an account the gateway could not read; it carries no data. */
  readonly warn?: (code: "bank_account_unverified") => void;
}

export interface StartupViolation {
  readonly code:
    | ConfigViolationCode
    | "public_secret"
    | "unsupported_runtime"
    | "bank_account_unavailable"
    | "bank_account_inactive"
    | "bank_account_clabe_mismatch"
    | "store_account_mismatch"
    | "gateway_account_mismatch"
    | "gateway_credential_mismatch"
    | "gateway_url_mismatch";
}

function publicSecretViolations(
  env: StartupValidationInput["env"],
  apiKey: string,
  webhookSecrets: unknown,
): StartupViolation[] {
  const hookValues: readonly unknown[] = Array.isArray(webhookSecrets) ? webhookSecrets : [];
  const secrets = [apiKey, ...hookValues].filter(
    (value): value is string => typeof value === "string" && value !== "",
  );
  const violations: StartupViolation[] = [];
  for (const [key, value] of Object.entries(env)) {
    const name = key.toUpperCase();
    if (!name.startsWith("NEXT_PUBLIC_")) continue;
    const providerSecretName = name.includes("PEY") && (name.includes("KEY") || name.includes("SECRET"));
    if (
      providerSecretName ||
      (typeof value === "string" && secrets.some((secret) => value.includes(secret)))
    ) {
      violations.push({ code: "public_secret" });
    }
  }
  return violations;
}

/**
 * Collects local violations before calling the supplied account reader. In particular, a gateway
 * URL that fails validation must never receive a credential. The result contains only fixed codes.
 */
export async function validateStartup(input: StartupValidationInput): Promise<readonly StartupViolation[]> {
  const { config, profile, apiKey, env, runtime, gateway, getBankAccount } = input;
  const checked = validateConfig(config, profile);
  const violations: StartupViolation[] = checked.ok ? [] : checked.violations.map(({ code }) => ({ code }));
  violations.push(...publicSecretViolations(env, apiKey, config["webhookSecrets"]));
  if (runtime.edgeRuntime !== undefined || !runtime.nodeVersion?.trim()) {
    violations.push({ code: "unsupported_runtime" });
  }
  const approvedClabe = config["approvedClabe"];
  const approvalPresent = typeof approvedClabe === "string" && /^\d{18}$/.test(approvedClabe);
  if (config["environment"] === "test" && !approvalPresent) {
    violations.push({ code: "clabe_not_approved" });
  }
  if (gateway !== undefined && gateway.baseUrl !== config["gatewayBaseUrl"]) {
    violations.push({ code: "gateway_url_mismatch" });
  }
  if (!checked.ok) return violations;
  const { bankAccountId } = checked.value;
  if (violations.length > 0) return violations;

  let account: Awaited<ReturnType<PaymentGatewayPort["getBankAccount"]>>;
  try {
    account = await getBankAccount(bankAccountId);
  } catch {
    return [{ code: "bank_account_unavailable" }];
  }
  if (account === "not_found") {
    // pey reads only accounts registered through the API with this key. In test mode the approved
    // CLABE is already required above, so startup proceeds and says the account went unverified.
    if (config["environment"] !== "test") return [{ code: "bank_account_unavailable" }];
    input.warn?.("bank_account_unverified");
    return violations;
  }
  if (!account) return [{ code: "bank_account_unavailable" }];
  if (account.active !== true) violations.push({ code: "bank_account_inactive" });
  if (account.clabe !== approvedClabe) violations.push({ code: "bank_account_clabe_mismatch" });
  return violations;
}
