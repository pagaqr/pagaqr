// CoDi payment gateway adapter for the pey API.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Centavos } from "../../core/money.js";
import type { VerifiedNotice } from "../../core/decision.js";
import type { GatewayProfile } from "../../core/config.js";
import type { CreateChargeResult, GatewayTransaction, PaymentGatewayPort } from "../../ports/outbound.js";
import { bindPeyTransport } from "./transport.js";

export type { CreateChargeResult };

export interface PeyGatewayOptions {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly bankAccountId: string;
  readonly fetch?: typeof fetch;
  /** How long to wait for pey before giving up; for a charge, giving up makes it uncertain. */
  readonly timeoutMs?: number;
}

// The documented test account and the public synthetic secret used by the local simulator.
const TEST_CLABES = Object.freeze(["012180015826225713", "000000000000000000"]);
const TEST_WEBHOOK_SHA256 = "2cf2c6077769e8f910ed119ac8fa288d12817d4fdcef245576c752a076d3217a";

/** Provider vocabulary and production exclusions supplied even if a store omits its test lists. */
export const PEY_PROFILE: GatewayProfile = Object.freeze({
  payableTypeByChannel: Object.freeze({ qr: "API_CODI_QR", push: "API_CODI_PN" }),
  officialBaseUrl: "https://api.pey.mx",
  testClabes: TEST_CLABES,
  testWebhookSecrets: Object.freeze([]),
  isTestWebhookSecret: (secret: string) =>
    createHash("sha256")
      .update(Buffer.from(secret.slice(6), "base64"))
      .digest("hex") === TEST_WEBHOOK_SHA256,
});

/** `15000` → `150.00`, with integers only: the amount never passes through a binary fraction. */
export function amountLiteral(amount: Centavos): string {
  const pesos = Math.trunc(amount / 100);
  const cents = amount % 100;
  return `${String(pesos)}.${String(cents).padStart(2, "0")}`;
}

/** A JSON number as it was written in the body: its literal survives, unlike a parsed Number. */
class JsonNumber {
  constructor(readonly literal: string) {}
}

type Reviver = (this: unknown, key: string, value: unknown, context?: { source?: string }) => unknown;

/** Parses JSON keeping every number as its source literal (Node's `JSON.parse` source access). */
function parseWithLiterals(text: string): unknown {
  const reviver: Reviver = (_key, value, context) =>
    typeof value === "number" && typeof context?.source === "string" ? new JsonNumber(context.source) : value;
  return JSON.parse(text, reviver as Parameters<typeof JSON.parse>[1]);
}

const literal = (value: unknown): string | undefined =>
  value instanceof JsonNumber ? value.literal : undefined;
const text = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !(value instanceof JsonNumber)
    ? (value as Record<string, unknown>)
    : {};

/** The gateway transaction from pey's `GET /transaction/{id}` body, or undefined if a field is not what pey documents. */
function toGatewayTransaction(body: unknown, bankAccountId?: string): GatewayTransaction | undefined {
  const tx = record(body);
  const id = text(tx["id"]);
  const breakdown = record(tx["amountBreakdown"]);
  const status = text(tx["status"]);
  const paymentMethod = text(tx["paymentMethod"]);
  const payableType = text(tx["payableType"]);
  const currency = text(tx["currency"]);
  const amount = literal(tx["amount"]);
  if (!id || !status || !paymentMethod || !payableType || !currency || amount === undefined) return undefined;
  const datePaid = literal(tx["datePaid"]);
  const optional = (key: string, value: string | undefined) => (value === undefined ? {} : { [key]: value });
  return {
    transactionId: id,
    status,
    paymentMethod,
    payableType,
    currency,
    amount,
    ...optional("base", literal(breakdown["base"])),
    ...optional("tip", literal(breakdown["tip"])),
    ...optional("fee", literal(breakdown["fee"])),
    ...optional("applicationFee", literal(tx["applicationFee"])),
    // The attempt keeps the QR's id for a QR and the transaction's own id for a push.
    ...optional("chargeId", payableType === PUSH_PAYABLE ? id : text(tx["payableId"])),
    // pey returns the charge's concept, which carries the attempt reference, as its description.
    ...optional("reference", text(tx["description"])),
    ...optional("bankAccountId", bankAccountId),
    ...(datePaid !== undefined && /^\d+$/.test(datePaid)
      ? { paidAt: new Date(Number(datePaid) * 1000) }
      : {}),
  };
}

/**
 * Reads a verified pey notice. The charge is the QR's id for a QR payment and the transaction's
 * own id for a push. A notice without one of its fields is not something pey documents, so it
 * gives no notice at all.
 */
export function parsePeyNotice(body: string): VerifiedNotice | undefined {
  let parsed: unknown;
  try {
    parsed = parseWithLiterals(body);
  } catch {
    return undefined;
  }
  const notice = record(parsed);
  const type = notice["type"];
  if (type !== "codi.qr.payment_received" && type !== "codi.pn.payment_received") return undefined;
  const transactionId = text(notice["transactionId"]);
  const chargeId = type === "codi.qr.payment_received" ? text(notice["codiQrId"]) : transactionId;
  const apiKeyId = text(notice["apiKeyId"]);
  const bankAccountId = text(notice["bankAccountId"]);
  const amount = literal(notice["amount"]);
  if (!transactionId || !chargeId || !apiKeyId || !bankAccountId || amount === undefined) return undefined;
  return { transactionId, chargeId, apiKeyId, bankAccountId, amount };
}

/** A request to pey that takes longer than this is given up; for a charge, that makes it uncertain. */
const TIMEOUT_MS = 10_000;
/** pey's payable type for a push charge: its transaction is the charge the attempt stored. */
const PUSH_PAYABLE = "API_CODI_PN";

/**
 * Only a client error proves pey refused the charge. A timeout or a rate limit is not a refusal,
 * and an unexpected success may have created the charge: neither frees the order.
 */
const isDefiniteRejection = (status: number) =>
  status >= 400 && status < 500 && status !== 408 && status !== 429;

/** pey refuses a push that expires sooner; a QR is held to the same floor so it never lives forever. */
const MIN_EXPIRATION_SECONDS = 360;

export function createPeyGateway(options: PeyGatewayOptions): PaymentGatewayPort {
  const doFetch = bindPeyTransport(options.fetch ?? fetch);
  const timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
  const { bankAccountId, baseUrl, apiKey } = options;
  // Derive equal-size values with a different salt in each gateway instance.
  const comparisonSalt = randomBytes(16);
  const digest = (value: string) => scryptSync(value, comparisonSalt, 32);
  let apiKeyDigest: Buffer | undefined;
  const base = baseUrl.replace(/\/+$/, "");
  const headers = { authorization: `Bearer ${apiKey}`, "content-type": "application/json" };

  /**
   * Sends a charge request. The body is written by hand so the amount keeps its exact literal.
   * pey has no idempotency key: once the request may have reached it, only a definite rejection
   * proves no charge exists. Anything else is uncertain and blocks a new charge until it expires.
   */
  async function create(
    path: "/codi/qr" | "/codi/pn",
    expected: 200 | 201,
    input: { readonly amount: Centavos; readonly reference: string; readonly expiresInSeconds: number },
    extra: Readonly<Record<string, string>>,
  ): Promise<CreateChargeResult> {
    // An amount of zero is an open-amount QR in pey: the payer would choose what to pay.
    if (!Number.isSafeInteger(input.amount) || input.amount < 1) return { kind: "rejected", status: 0 };
    if (!Number.isSafeInteger(input.expiresInSeconds) || input.expiresInSeconds < MIN_EXPIRATION_SECONDS) {
      return { kind: "rejected", status: 0 };
    }
    const fields = Object.entries({
      bankAccountId,
      concept: input.reference,
      ...extra,
    })
      .map(([key, value]) => `${JSON.stringify(key)}:${JSON.stringify(value)}`)
      .join(",");
    const body = `{"amount":${amountLiteral(input.amount)},${fields},"expiration":${String(input.expiresInSeconds)}}`;
    let created: Record<string, unknown>;
    try {
      const response = await doFetch(`${base}${path}`, {
        method: "POST",
        headers,
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status !== expected) {
        return isDefiniteRejection(response.status)
          ? { kind: "rejected", status: response.status }
          : { kind: "uncertain" };
      }
      created = record(JSON.parse(await response.text()));
    } catch {
      return { kind: "uncertain" };
    }
    // A QR is identified by its id; a push, by the transaction pey opens for it.
    const chargeId = text(path === "/codi/qr" ? created["id"] : created["transactionId"]);
    if (!chargeId?.trim()) return { kind: "uncertain" };
    if (path === "/codi/pn") return { kind: "created", chargeId };
    const qrString = text(created["qrString"]);
    if (!qrString?.trim()) return { kind: "uncertain" };
    const qrImage = text(created["qrImage"]);
    return {
      kind: "created",
      chargeId,
      qrString,
      ...(qrImage === undefined ? {} : { qrImage }),
    };
  }

  /** GET with pey's credentials and the timeout; any failure is undefined, never an exception. */
  async function getJson(path: string): Promise<unknown> {
    const result = await getWithStatus(path);
    return result?.status === 200 ? result.body : undefined;
  }

  /** Like getJson, but keeps the status so a caller can tell an exact 404 from any other failure. */
  async function getWithStatus(path: string): Promise<{ status: number; body: unknown } | undefined> {
    try {
      const response = await doFetch(`${base}${path}`, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (response.status !== 200) return { status: response.status, body: undefined };
      return { status: 200, body: parseWithLiterals(await response.text()) };
    } catch {
      return undefined;
    }
  }

  return {
    /** The gateway's vocabulary for the core, and how it reads its own notices. */
    profile: PEY_PROFILE,
    baseUrl,
    bankAccountId,
    isCredential(candidate: string) {
      if (!candidate || !apiKey) return false;
      apiKeyDigest ??= digest(apiKey);
      return timingSafeEqual(digest(candidate), apiKeyDigest);
    },
    parseNotice: parsePeyNotice,

    createQrCharge(input: {
      readonly amount: Centavos;
      readonly reference: string;
      readonly expiresInSeconds: number;
    }): Promise<CreateChargeResult> {
      return create("/codi/qr", 201, input, {});
    },

    createPushCharge(input: {
      readonly amount: Centavos;
      readonly phone: string;
      readonly reference: string;
      readonly expiresInSeconds: number;
    }): Promise<CreateChargeResult> {
      return create("/codi/pn", 200, input, { phoneNumber: input.phone });
    },

    /** The authenticated query of one transaction; anything but a valid 200 is no evidence. */
    async getTransaction(transactionId: string): Promise<GatewayTransaction | undefined> {
      const body = await getJson(`/transaction/${encodeURIComponent(transactionId)}`);
      return body === undefined ? undefined : toGatewayTransaction(body);
    },

    /** One page of the account's paid transactions; each carries the account it was queried by. */
    async listAccountTransactions(input: {
      readonly bankAccountId: string;
      readonly cursor?: string;
    }): Promise<
      { readonly items: readonly GatewayTransaction[]; readonly nextCursor: string | null } | undefined
    > {
      const query = input.cursor === undefined ? "" : `?nextToken=${encodeURIComponent(input.cursor)}`;
      const page = record(
        await getJson(`/transaction/bank-account/${encodeURIComponent(input.bankAccountId)}${query}`),
      );
      const items = page["items"];
      const next = page["nextToken"];
      if (!Array.isArray(items) || (next !== null && typeof next !== "string")) return undefined;
      const parsed: GatewayTransaction[] = [];
      for (const item of items) {
        const transaction = toGatewayTransaction(item, input.bankAccountId);
        if (!transaction) return undefined;
        parsed.push(transaction);
      }
      return { items: parsed, nextCursor: next };
    },

    /**
     * The bank account as pey knows it: its CLABE and whether CoDi is active on it. pey only reads
     * accounts registered through the API with the same key, so an exact 404 is reported apart.
     */
    async getBankAccount(
      bankAccountId: string,
    ): Promise<{ readonly clabe: string; readonly active: boolean } | "not_found" | undefined> {
      const result = await getWithStatus(`/bank-account/${encodeURIComponent(bankAccountId)}`);
      if (result?.status === 404) return "not_found";
      if (result?.status !== 200) return undefined;
      const account = record(result.body);
      const clabe = text(account["clabe"]);
      const status = text(account["codiStatus"]);
      if (clabe === undefined || status === undefined) return undefined;
      return { clabe, active: status === "ACTIVE" };
    },
  };
}

export type PeyGateway = ReturnType<typeof createPeyGateway>;
