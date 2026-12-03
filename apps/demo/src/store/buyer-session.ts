import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * The buyer's session: 128 random bits in a cookie the page's scripts cannot read. An order keeps only the SHA-256 of
 * the session that created it, so the store's data never holds a session that could open an order.
 */
export const BUYER_COOKIE = "pagaqr_buyer";
const FORMAT = /^[A-Za-z0-9_-]{22}$/;
const THIRTY_DAYS_SECONDS = 30 * 24 * 60 * 60;

export const newBuyerSession = (): string => randomBytes(16).toString("base64url");

export const isBuyerSession = (value: unknown): value is string =>
  typeof value === "string" && FORMAT.test(value);

export const buyerSessionHash = (session: string): string =>
  createHash("sha256").update(session).digest("hex");

/** The buyer session in a Cookie header, or undefined when it is absent or malformed. */
export function readBuyerSession(cookieHeader: string | null | undefined): string | undefined {
  for (const part of (cookieHeader ?? "").split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === BUYER_COOKIE) {
      const session = value.join("=");
      return isBuyerSession(session) ? session : undefined;
    }
  }
  return undefined;
}

/** The Set-Cookie value for a new session; Secure whenever the store is served over HTTPS. */
export const buyerSessionCookie = (session: string, secure: boolean): string =>
  `${BUYER_COOKIE}=${session}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${String(THIRTY_DAYS_SECONDS)}` +
  (secure ? "; Secure" : "");

/** Whether the session is the one that created the order, compared in constant time. */
export function ownsOrder(owner: string | undefined, session: string | undefined): boolean {
  if (owner === undefined || session === undefined || !isBuyerSession(session)) return false;
  const expected = Buffer.from(owner, "hex");
  const actual = Buffer.from(buyerSessionHash(session), "hex");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
