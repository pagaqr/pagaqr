import { createHmac } from "node:crypto";

type Rule =
  | "event"
  | "number"
  | "accountType"
  | "bankCode"
  | "date"
  | "ulid"
  | "qrId"
  | "reference"
  | "concept"
  | "description"
  | "clabe"
  | "tracking"
  | "name"
  | "order"
  | "email"
  | "metadata"
  | "external";
type Shape = Readonly<Record<string, Rule>>;

const ROOT: Shape = {
  type: "event",
  amount: "number",
  apiKeyId: "ulid",
  bankAccountId: "ulid",
  transactionId: "ulid",
  codiQrId: "qrId",
  concept: "concept",
  datePaid: "date",
  numRef: "reference",
  metadata: "metadata",
};
const METADATA: Shape = {
  clabe: "clabe",
  bankCode: "bankCode",
  accountType: "accountType",
  description: "description",
  trackingKey: "tracking",
  name: "name",
  payerName: "name",
  externalMetadata: "external",
};
const EXTERNAL: Shape = { orderId: "order", customerEmail: "email", customerName: "name" };
const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const STRING = /"(?:[^"\\]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
const ULID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const BASE32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function reject(): never {
  throw new Error("The raw JSON is outside the capture policy");
}

function textReplacement(rule: Rule, value: string, seed: Buffer): string | undefined {
  function token(domain: string, alphabet: string, length: number): string {
    const hash = createHmac("sha256", seed).update(domain).update("\0").update(value).digest();
    return Array.from(hash.subarray(0, length), (byte) => alphabet.charAt(byte % alphabet.length)).join("");
  }
  const ulid = () => token("ulid", BASE32.slice(0, 8), 1) + token("ulid", BASE32, 25);
  switch (rule) {
    case "event":
      if (value === "codi.qr.payment_received" || value === "codi.pn.payment_received") return undefined;
      return reject();
    case "ulid":
      return ULID.test(value) ? ulid() : reject();
    case "qrId":
      if (ULID.test(value)) return ulid();
      return /^[0-9a-f]{10}$/i.test(value) ? token("qr", "0123456789abcdef", 10) : reject();
    case "reference":
      return /^\d{0,7}$/.test(value) ? token("reference", "0123456789", value.length) : reject();
    case "clabe":
      return /^\d{18}$/.test(value) ? "000000000000000000" : reject();
    case "tracking":
      return /^[0-9A-Za-z]{1,30}$/.test(value)
        ? token(
            "tracking",
            /^\d+$/.test(value) ? "0123456789" : "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ",
            value.length,
          )
        : reject();
    case "concept":
      return "CONCEPTO SINTETICO";
    case "description":
      return "DESCRIPCION SINTETICA";
    case "name":
      return "PAGADOR SINTETICO";
    case "email":
      return "fixture@example.invalid";
    case "order":
      return /^\d{1,24}$/.test(value) ? token("order", "0123456789", value.length) : "ORDEN SINTETICA";
    default:
      return reject();
  }
}

export function redactTokens(text: string, seed: Buffer): string {
  const output: string[] = [];
  let pos = 0;
  let kept = 0;

  function spaces(): void {
    while (pos < text.length && /[ \t\r\n]/.test(text.charAt(pos))) pos++;
  }
  function take(pattern: RegExp): string {
    pattern.lastIndex = pos;
    const match = pattern.exec(text)?.[0];
    if (!match) return reject();
    pos = pattern.lastIndex;
    return match;
  }
  function replace(start: number, replacement: string): void {
    output.push(text.slice(kept, start), replacement);
    kept = pos;
  }
  function value(rule: Rule): void {
    if (rule === "metadata" || rule === "external") {
      object(rule === "metadata" ? METADATA : EXTERNAL);
      return;
    }
    const start = pos;
    if (rule === "number" || rule === "date" || rule === "bankCode" || rule === "accountType") {
      const literal = take(NUMBER);
      if (rule === "date") {
        if (!/^\d{1,12}$/.test(literal)) return reject();
        replace(start, "1800000000");
      }
      if (rule === "bankCode") {
        if (!/^\d{5}$/.test(literal)) return reject();
        replace(start, "99999");
      }
      if (rule === "accountType" && !/^\d{2}$/.test(literal)) return reject();
      return;
    }
    const decoded = JSON.parse(take(STRING)) as string;
    const replacement = textReplacement(rule, decoded, seed);
    if (replacement !== undefined) replace(start, JSON.stringify(replacement));
  }
  function object(shape: Shape): Set<string> {
    const keys = new Set<string>();
    if (text.charAt(pos++) !== "{") return reject();
    spaces();
    if (text.charAt(pos) === "}") {
      pos++;
      return keys;
    }
    for (;;) {
      const key = JSON.parse(take(STRING)) as string;
      if (keys.has(key) || !Object.hasOwn(shape, key)) return reject();
      keys.add(key);
      const rule = shape[key];
      spaces();
      if (!rule || text.charAt(pos++) !== ":") return reject();
      spaces();
      value(rule);
      spaces();
      const delimiter = text.charAt(pos++);
      if (delimiter === "}") return keys;
      if (delimiter !== ",") return reject();
      spaces();
    }
  }

  spaces();
  const keys = object(ROOT);
  spaces();
  if (pos !== text.length || !["type", "amount", "transactionId"].every((key) => keys.has(key)))
    return reject();
  output.push(text.slice(kept));
  return output.join("");
}
