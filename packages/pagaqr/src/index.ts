// Verifiable CoDi checkout SDK for online stores, built on the pey API.
// Server entry: the browser condition resolves to a guard instead (see package.json exports).

export const PAGAQR_ENTRY = "server";

export { centavosSinValidar, type Centavos } from "./core/money.js";
export { assertNever, type PaymentState } from "./core/payment.js";
export type { IncidentReason, PaymentDecision, PendingReason } from "./core/decision.js";
export type * from "./ports/outbound.js";
export type * from "./ports/inbound.js";
