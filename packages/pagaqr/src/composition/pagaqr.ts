import {
  validateStartup,
  type StartupValidationInput,
  type StartupViolation,
} from "../adapters/config/index.js";
import { assertSafeLogger, type SafeLogger } from "../adapters/logger/index.js";
import { createPagaqrPort, type PagaqrDeps } from "../app/create-pagaqr.js";
import type { PagaqrInboundPort } from "../ports/inbound.js";

export interface CreatePagaqrDeps extends Omit<PagaqrDeps, "logger"> {
  /** Use the same credentials and provider profile as the configured gateway. */
  readonly startup: Pick<StartupValidationInput, "apiKey" | "profile">;
  readonly logger: SafeLogger;
}

export class PagaqrStartupError extends Error {
  readonly codes: readonly StartupViolation["code"][];

  constructor(violations: readonly StartupViolation[]) {
    const codes = violations.map(({ code }) => code);
    super(`Pagaqr startup refused: ${codes.join(", ")}`);
    this.name = "PagaqrStartupError";
    this.codes = Object.freeze(codes);
  }
}

/**
 * The account startup validates must be the one the store accepts payments into and the one the
 * gateway charges to; otherwise money would go to an account whose CLABE nobody checked. A config
 * without a valid account is already refused by its own check.
 */
function accountWiring(deps: CreatePagaqrDeps): StartupViolation[] {
  const validated: unknown = deps.config.bankAccountId;
  if (typeof validated !== "string" || validated === "") return [];
  const violations: StartupViolation[] = [];
  if (deps.store.bankAccountId !== validated) violations.push({ code: "store_account_mismatch" });
  if (deps.gateway.bankAccountId !== validated) violations.push({ code: "gateway_account_mismatch" });
  return violations;
}

/**
 * Startup searches public variables for the declared key, so it must be the key the gateway really
 * sends; the gateway confirms it without revealing its own.
 */
function credentialWiring(deps: CreatePagaqrDeps): StartupViolation[] {
  return deps.gateway.isCredential(deps.startup.apiKey) ? [] : [{ code: "gateway_credential_mismatch" }];
}

/** Publishes the application port only after the configured account and host pass startup. */
export async function createPagaqr(input: CreatePagaqrDeps): Promise<PagaqrInboundPort> {
  const { bankAccountId, apiKeyId } = input.store;
  const deps = { ...input, config: { ...input.config }, store: { bankAccountId, apiKeyId } };
  assertSafeLogger(deps.logger);
  const port = createPagaqrPort(deps);
  const wiring = [...accountWiring(deps), ...credentialWiring(deps)];
  const runtimeProcess = globalThis.process;
  const nodeVersion = runtimeProcess?.versions?.node;
  const { profile } = deps.startup;
  const violations = await validateStartup({
    config: deps.config,
    apiKey: deps.startup.apiKey,
    profile: {
      ...profile,
      testClabes: [...profile.testClabes, ...(deps.gateway.profile.testClabes ?? [])],
      isTestWebhookSecret: (secret) =>
        profile.isTestWebhookSecret?.(secret) === true ||
        deps.gateway.profile.isTestWebhookSecret?.(secret) === true,
    },
    gateway: deps.gateway,
    env: runtimeProcess?.env ?? {},
    runtime: {
      edgeRuntime: (globalThis as { EdgeRuntime?: unknown }).EdgeRuntime,
      ...(nodeVersion === undefined ? {} : { nodeVersion }),
    },
    getBankAccount: (id) => deps.gateway.getBankAccount(id),
    warn: (code) => deps.logger.event(code, {}),
  });
  if (wiring.length + violations.length > 0) throw new PagaqrStartupError([...wiring, ...violations]);
  return port;
}
