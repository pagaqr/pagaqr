export interface AccountInput {
  clabe?: string;
  codiStatus?: "ACTIVE" | "PENDING" | "PROCESSING" | "ERROR";
}

export interface PaymentReceipt {
  transactionId: string;
  codiQrId?: string;
}

interface Charge {
  id: string;
  channel: "qr" | "pn";
  cents: bigint;
  bankAccountId: string;
  start: number;
  expiration: number;
  concept: string;
  numRef: string;
  metadata: Record<string, string>;
}

interface Transaction {
  id: string;
  charge: Charge;
  cents: bigint;
  paidAt?: number;
}

interface Reply {
  status: number;
  body: unknown;
  amountLiteral?: string;
  createdId?: string;
  phoneFingerprint?: string;
}

type JsonObject = Record<string, unknown>;

const ULID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const API_KEY_ID = "01ARZ3NDEKTSV4RRFFQ69G5FAW";
const BANK_ACCOUNT_ID = "01ARZ3NDEKTSV4RRFFQ69G5FAX";
const SECRET = "whsec_" + Buffer.from(new Uint8Array(32).fill(81)).toString("base64");

export function errorReply(status: number, type: string, message: string): Reply {
  return { status, body: { error: { message, type, requestId: "mock-request" } } };
}

function missing(type = "NOT_FOUND"): Reply {
  return errorReply(404, type, "Resource not found");
}

function invalid(type = "INVALID_PARAMETERS"): Reply {
  return errorReply(400, type, "Invalid request");
}

function asCents(text: string): bigint | undefined {
  const parts = /^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(text);
  if (!parts?.[1]) return undefined;
  const fraction = parts[2] ?? "";
  const digits = parts[1] + fraction;
  const scale = 2 + Number(parts[3] ?? "0") - fraction.length;
  if (digits.length > 80 || !Number.isInteger(scale) || Math.abs(scale) > 80) return undefined;
  const value = BigInt(digits);
  if (scale >= 0) return value * 10n ** BigInt(scale);
  const divisor = 10n ** BigInt(-scale);
  return value % divisor === 0n ? value / divisor : undefined;
}

export function wireAmount(cents: bigint): unknown {
  const negative = cents < 0n ? "-" : "";
  const absolute = cents < 0n ? -cents : cents;
  const decimal = `${negative}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
  return (JSON as typeof JSON & { rawJSON(text: string): unknown }).rawJSON(decimal);
}

function parsePost(text: string): { data: JsonObject; amountLiteral: string } | undefined {
  try {
    const amounts = new WeakMap<object, string>();
    const data: unknown = JSON.parse(
      text,
      function (this: object, key: string, val: unknown, context?: { source?: string }) {
        if (key === "amount" && typeof val === "number" && context?.source) amounts.set(this, context.source);
        return val;
      },
    );
    if (data === null || typeof data !== "object" || Array.isArray(data)) return undefined;
    const obj = data as JsonObject;
    return { data: obj, amountLiteral: amounts.get(obj) ?? "" };
  } catch {
    return undefined;
  }
}

function readMetadata(source: unknown): Record<string, string> | undefined {
  if (source === undefined) return {};
  if (source === null || typeof source !== "object" || Array.isArray(source)) return undefined;
  const parts = Object.entries(source) as [string, unknown][];
  if (parts.length > 50) return undefined;
  const result: [string, string][] = [];
  for (const [key, val] of parts) {
    if (key.length > 40 || (val !== null && !["string", "number", "boolean"].includes(typeof val))) {
      return undefined;
    }
    const text = String(val);
    if (text.length > 500) return undefined;
    result.push([key, text]);
  }
  return Object.fromEntries(result);
}

function transactionView(tx: Transaction, includePayable: boolean): JsonObject {
  return {
    id: tx.id,
    status: tx.paidAt === undefined ? "PENDING" : "PAID",
    amount: wireAmount(tx.cents),
    amountBreakdown: { base: wireAmount(tx.cents), tip: 0, fee: 0 },
    currency: "MXN",
    paymentMethod: "CODI",
    ...(includePayable
      ? { payableType: tx.charge.channel === "qr" ? "API_CODI_QR" : "API_CODI_PN", payableId: tx.charge.id }
      : {}),
    applicationFee: 0,
    description: tx.charge.concept,
    dateCreated: Math.floor(tx.charge.start / 1000),
    ...(tx.paidAt === undefined ? {} : { datePaid: Math.floor(tx.paidAt / 1000) }),
    metadata: { externalMetadata: tx.charge.metadata },
  };
}

function page(items: Transaction[], url: URL, max: number, scope: string, includePayable: boolean): Reply {
  const cursor = url.searchParams.get("nextToken");
  const cursorFor = (offset: number) => Buffer.from(`${scope}:${offset}`).toString("base64url");
  let offset = 0;
  if (cursor !== null) {
    const value = Buffer.from(cursor, "base64url").toString("utf8");
    offset = Number(value.slice(value.lastIndexOf(":") + 1));
    if (!Number.isSafeInteger(offset) || offset < max || offset % max !== 0 || cursorFor(offset) !== cursor) {
      return invalid();
    }
  }
  items.reverse().sort((a, b) => (b.paidAt ?? b.charge.start) - (a.paidAt ?? a.charge.start));
  return {
    status: 200,
    body: {
      items: items.slice(offset, offset + max).map((tx) => transactionView(tx, includePayable)),
      nextToken: offset + max < items.length ? cursorFor(offset + max) : null,
    },
  };
}

export function createState(clock: () => number, credentials?: MockCredentials) {
  const accounts = new Map<string, Required<AccountInput>>();
  const charges = new Map<string, Charge>();
  const transactions = new Map<string, Transaction>();
  let sequence = 0n;
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

  function nextUlid(): string {
    let n = (BigInt(Math.floor(clock())) << 80n) | ++sequence;
    let id = "";
    for (let pos = 0; pos < 26; pos++) {
      id = (alphabet[Number(n & 31n)] ?? "0") + id;
      n >>= 5n;
    }
    return id;
  }

  function prepareAccount(id: string, account?: AccountInput): void {
    const clabe = account?.clabe ?? "000000000000000000";
    if (!ULID.test(id) || !/^\d{18}$/.test(clabe)) throw new Error("Invalid synthetic bank account");
    accounts.set(id, { clabe, codiStatus: account?.codiStatus ?? "ACTIVE" });
  }

  function pay(id: string, amountCents?: bigint): PaymentReceipt {
    const charge = charges.get(id);
    const now = clock();
    if (!charge || (charge.expiration !== 0 && now >= charge.start + charge.expiration * 1000)) {
      throw new Error("Synthetic charge not found or expired");
    }
    const cents = amountCents ?? charge.cents;
    if (cents <= 0n) throw new Error("Synthetic payment requires a positive amount");
    const transactionId = charge.channel === "qr" ? nextUlid() : charge.id;
    const existing = transactions.get(transactionId);
    if (existing?.paidAt === undefined)
      transactions.set(transactionId, { id: transactionId, charge, cents, paidAt: now });
    return charge.channel === "qr" ? { transactionId, codiQrId: id } : { transactionId };
  }

  function createCharge(channel: "qr" | "pn", rawBody: string): Reply {
    const parsed = parsePost(rawBody);
    if (!parsed) return invalid("INVALID_REQUEST");
    const { data, amountLiteral } = parsed;
    const cents = asCents(amountLiteral);
    if (cents === undefined || (channel === "pn" && (cents <= 0n || cents > 100_000_000n))) {
      return invalid("INVALID_AMOUNT");
    }
    const expiration = data["expiration"] === undefined ? (channel === "pn" ? 360 : 0) : data["expiration"];
    if (
      typeof expiration !== "number" ||
      !Number.isSafeInteger(expiration) ||
      (expiration < 360 && (channel === "pn" || expiration !== 0))
    ) {
      return invalid("INVALID_PARAMETER");
    }
    const phone = data["phoneNumber"];
    if (channel === "pn" && (typeof phone !== "string" || !/^\d{10}$/.test(phone))) {
      return invalid("INVALID_PARAMETER");
    }
    const bankAccountId = data["bankAccountId"] === undefined ? BANK_ACCOUNT_ID : data["bankAccountId"];
    const numRef = data["numRef"] === undefined ? "0" : data["numRef"];
    const concept = data["concept"] === undefined ? "" : data["concept"];
    const generateImage = data["generateImage"];
    const metadata = readMetadata(data["metadata"]);
    if (
      typeof bankAccountId !== "string" ||
      !ULID.test(bankAccountId) ||
      typeof numRef !== "string" ||
      !/^\d{1,7}$/.test(numRef) ||
      typeof concept !== "string" ||
      (channel === "qr" && concept.length > 40) ||
      !metadata ||
      (generateImage !== undefined && typeof generateImage !== "boolean")
    ) {
      return invalid("INVALID_PARAMETER");
    }
    if (accounts.get(bankAccountId)?.codiStatus !== "ACTIVE") return invalid("INVALID_STATE");
    const id = channel === "pn" ? nextUlid() : (++sequence).toString(16).padStart(10, "0");
    const charge = {
      id,
      channel,
      cents,
      bankAccountId,
      start: clock(),
      expiration,
      concept,
      numRef,
      metadata,
    };
    charges.set(id, charge);
    if (channel === "pn") {
      transactions.set(id, { id, charge, cents });
      return {
        status: 200,
        body: { transactionId: id, codiId: sequence.toString().padStart(20, "0") },
        amountLiteral,
        createdId: id,
        phoneFingerprint: createHash("sha256").update(String(phone)).digest("hex"),
      };
    }
    return {
      status: 201,
      body: { id, qrString: JSON.stringify({ TYP: 1, v: "01", ic: 0, IDC: id }), qrImage: null },
      amountLiteral,
      createdId: id,
    };
  }

  prepareAccount(BANK_ACCOUNT_ID);
  return {
    apiKey: credentials?.apiKey ?? "pagaqr-local-test-key",
    apiKeyId: credentials?.apiKeyId ?? API_KEY_ID,
    bankAccountId: BANK_ACCOUNT_ID,
    webhookSecret: credentials?.webhookSecret ?? SECRET,
    prepareAccount,
    pay,
    clock,
    accounts,
    charges,
    transactions,
    createCharge,
  };
}

export function reply(state: ReturnType<typeof createState>, method: string, url: URL, body: string): Reply {
  const path = url.pathname;
  if (method === "POST" && (path === "/codi/qr" || path === "/codi/pn")) {
    return state.createCharge(path === "/codi/qr" ? "qr" : "pn", body);
  }
  if (method !== "GET") return missing();
  const id = path.split("/").at(-1) ?? "";
  if (/^\/bank-account\/[^/]+$/.test(path)) {
    const account = state.accounts.get(id);
    return account
      ? {
          status: 200,
          body: {
            id,
            alias: "Synthetic",
            name: "Local Test",
            entity: "BUSINESS",
            dateCreated: 0,
            ...account,
          },
        }
      : missing("BANK_ACCOUNT_NOT_FOUND");
  }
  if (/^\/transaction\/bank-account\/[^/]+$/.test(path)) {
    if (!state.accounts.has(id)) return missing("BANK_ACCOUNT_NOT_FOUND");
    const items = [...state.transactions.values()].filter(
      (tx) => tx.paidAt !== undefined && tx.charge.bankAccountId === id,
    );
    return page(items, url, 80, path, true);
  }
  if (/^\/transaction\/codi\/qr\/[^/]+$/.test(path)) {
    if (state.charges.get(id)?.channel !== "qr") return missing();
    const items = [...state.transactions.values()].filter((tx) => tx.charge.id === id);
    return page(items, url, 20, path, false);
  }
  if (/^\/transaction\/[^/]+$/.test(path)) {
    const item = state.transactions.get(id);
    if (item) return { status: 200, body: transactionView(item, true) };
  }
  return missing();
}
import { createHash } from "node:crypto";

export interface MockCredentials {
  readonly apiKey: string;
  readonly apiKeyId: string;
  readonly webhookSecret: string;
}
