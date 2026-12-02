// CoDi payment gateway adapter for the pey API.
import type { Centavos } from "../../core/money.js";
import type { DecisionProfile, VerifiedNotice } from "../../core/decision.js";
import type { GatewayTransaction } from "../../ports/outbound.js";

export interface PeyGatewayOptions {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly bankAccountId: string;
  readonly fetch?: typeof fetch;
}

export type CreateChargeResult =
  | {
      readonly kind: "created";
      readonly chargeId: string;
      readonly qrString: string;
      readonly qrImage?: string;
    }
  | { readonly kind: "rejected"; readonly status: number }
  | { readonly kind: "uncertain" };

/** pey's own vocabulary, which the core needs to recognise a CoDi payment of each channel. */
export const PEY_PROFILE: DecisionProfile = {
  payableTypeByChannel: { qr: "API_CODI_QR", push: "API_CODI_PN" },
};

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
function toGatewayTransaction(body: unknown): GatewayTransaction | undefined {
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
    ...optional("chargeId", text(tx["payableId"])),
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
  const transactionId = text(notice["transactionId"]);
  const chargeId = text(notice["codiQrId"]) ?? transactionId;
  const apiKeyId = text(notice["apiKeyId"]);
  const bankAccountId = text(notice["bankAccountId"]);
  const amount = literal(notice["amount"]);
  if (!transactionId || !chargeId || !apiKeyId || !bankAccountId || amount === undefined) return undefined;
  return { transactionId, chargeId, apiKeyId, bankAccountId, amount };
}

/** A request to pey that takes longer than this is given up; for a charge, that makes it uncertain. */
const TIMEOUT_MS = 10_000;

export function createPeyGateway(options: PeyGatewayOptions) {
  const doFetch = options.fetch ?? fetch;
  const base = options.baseUrl.replace(/\/+$/, "");
  const headers = { authorization: `Bearer ${options.apiKey}`, "content-type": "application/json" };

  return {
    /** The gateway's vocabulary for the core, and how it reads its own notices. */
    profile: PEY_PROFILE,
    parseNotice: parsePeyNotice,

    async createQrCharge(input: {
      readonly amount: Centavos;
      readonly reference: string;
      readonly expiresInSeconds: number;
    }): Promise<CreateChargeResult> {
      // The body is written by hand so the amount keeps its exact literal: JSON.stringify(150)
      // would send `150`, and pey would read the same number, but the literal is the contract.
      const body = `{"amount":${amountLiteral(input.amount)},"bankAccountId":${JSON.stringify(
        options.bankAccountId,
      )},"concept":${JSON.stringify(input.reference)},"expiration":${String(input.expiresInSeconds)}}`;
      // pey has no idempotency key: once the request may have reached it, only a definite
      // rejection proves no charge exists. Anything else is uncertain and blocks a new charge.
      let response: Response;
      let created: { id?: unknown; qrString?: unknown; qrImage?: unknown };
      try {
        response = await doFetch(`${base}/codi/qr`, {
          method: "POST",
          headers,
          body,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (response.status === 429 || response.status >= 500) return { kind: "uncertain" };
        if (response.status !== 201) return { kind: "rejected", status: response.status };
        created = JSON.parse(await response.text()) as typeof created;
      } catch {
        return { kind: "uncertain" };
      }
      if (typeof created.id !== "string" || typeof created.qrString !== "string")
        return { kind: "uncertain" };
      return {
        kind: "created",
        chargeId: created.id,
        qrString: created.qrString,
        ...(typeof created.qrImage === "string" ? { qrImage: created.qrImage } : {}),
      };
    },

    /** The authenticated query of one transaction; anything but a valid 200 is no evidence. */
    async getTransaction(transactionId: string): Promise<GatewayTransaction | undefined> {
      try {
        const response = await doFetch(`${base}/transaction/${encodeURIComponent(transactionId)}`, {
          headers,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (response.status !== 200) return undefined;
        return toGatewayTransaction(parseWithLiterals(await response.text()));
      } catch {
        return undefined;
      }
    },
  };
}

export type PeyGateway = ReturnType<typeof createPeyGateway>;
