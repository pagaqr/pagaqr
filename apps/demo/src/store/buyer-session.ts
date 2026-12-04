import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * The buyer's session: 128 random bits in a cookie the page's scripts cannot read. An order keeps only the SHA-256 of
 * the session that created it, so the store's data never holds a session that could open an order.
 */
/**
 * Over HTTPS the cookie carries the __Host- prefix: the browser then refuses one set by a parent domain or another
 * path, so nobody but this host can plant a session on the buyer.
 */
export const buyerCookieName = (secure: boolean): string => (secure ? "__Host-pagaqr_buyer" : "pagaqr_buyer");
const FORMAT = /^[A-Za-z0-9_-]{22}$/;
const THIRTY_DAYS_SECONDS = 30 * 24 * 60 * 60;

export const newBuyerSession = (): string => randomBytes(16).toString("base64url");

export const isBuyerSession = (value: unknown): value is string =>
  typeof value === "string" && FORMAT.test(value);

export const buyerSessionHash = (session: string): string =>
  createHash("sha256").update(session).digest("hex");

/** The buyer session in a Cookie header, or undefined when it is absent or malformed. */
export function readBuyerSession(
  cookieHeader: string | null | undefined,
  secure = false,
): string | undefined {
  const expected = buyerCookieName(secure);
  for (const part of (cookieHeader ?? "").split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === expected) {
      const session = value.join("=");
      return isBuyerSession(session) ? session : undefined;
    }
  }
  return undefined;
}

/** The Set-Cookie value for a new session; Secure whenever the store is served over HTTPS. */
export const buyerSessionCookie = (session: string, secure: boolean): string =>
  `${buyerCookieName(secure)}=${session}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${String(THIRTY_DAYS_SECONDS)}` +
  (secure ? "; Secure" : "");

/** Whether the session is the one that created the order, compared in constant time. */
export function ownsOrder(owner: string | undefined, session: string | undefined): boolean {
  if (!isBuyerSession(session)) return false;
  const hasOwner = owner !== undefined && /^[0-9a-f]{64}$/.test(owner);
  // Compare the same digest lengths even when the lookup found no owner.
  const expected = Buffer.from(hasOwner ? owner : "0".repeat(64), "hex");
  const actual = Buffer.from(buyerSessionHash(session), "hex");
  const matches = timingSafeEqual(expected, actual);
  return hasOwner && matches;
}
