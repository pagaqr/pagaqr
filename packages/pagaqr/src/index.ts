// Verifiable CoDi checkout SDK for online stores, built on the pey API.
// Server entry: the browser condition resolves to a guard instead (see package.json exports).

export const PAGAQR_ENTRY = "server";

export {
  centavos,
  centavosSinValidar,
  parseCentavosLiteral,
  type Centavos,
  type CentavosIntegerError,
  type CentavosLiteralError,
  type CentavosResult,
} from "./core/money.js";
export {
  assertNever,
  nextPaymentState,
  type PaymentState,
  type TransitionError,
  type TransitionResult,
} from "./core/payment.js";
export {
  decidePayment,
  type AttemptView,
  type DecisionAlert,
  type DecisionInput,
  type DecisionProfile,
  type IncidentReason,
  type OrderView,
  type PaymentChannel,
  type PaymentDecision,
  type PendingReason,
  type StoreAccount,
  type TransactionEvidence,
  type VerifiedNotice,
} from "./core/decision.js";
export {
  validateConfig,
  type ConfigResult,
  type ConfigViolation,
  type ConfigViolationCode,
  type GatewayProfile,
  type PagaqrConfig,
} from "./core/config.js";
export { systemClock } from "./adapters/clock/index.js";
export {
  validateStartup,
  type StartupRuntime,
  type StartupValidationInput,
  type StartupViolation,
} from "./adapters/config/index.js";
export { createSafeLogger, type SafeLogEntry, type SafeLogger } from "./adapters/logger/index.js";
export type * from "./ports/outbound.js";
export type * from "./ports/inbound.js";
