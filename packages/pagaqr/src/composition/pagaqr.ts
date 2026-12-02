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

/** Publishes the application port only after the configured account and host pass startup. */
export async function createPagaqr(input: CreatePagaqrDeps): Promise<PagaqrInboundPort> {
  const deps = { ...input, config: { ...input.config } };
  assertSafeLogger(deps.logger);
  const port = createPagaqrPort(deps);
  const runtimeProcess = globalThis.process;
  const nodeVersion = runtimeProcess?.versions?.node;
  const violations = await validateStartup({
    config: deps.config,
    apiKey: deps.startup.apiKey,
    profile: deps.startup.profile,
    env: runtimeProcess?.env ?? {},
    runtime: {
      edgeRuntime: (globalThis as { EdgeRuntime?: unknown }).EdgeRuntime,
      ...(nodeVersion === undefined ? {} : { nodeVersion }),
    },
    getBankAccount: (id) => deps.gateway.getBankAccount(id),
  });
  if (violations.length > 0) throw new PagaqrStartupError(violations);
  return port;
}
