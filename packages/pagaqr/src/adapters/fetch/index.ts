// HTTP adapter over the standard Fetch API: raw body, signature verification before parsing.
import { Webhook } from "standardwebhooks";
import type { NoticeVerifierPort } from "../../ports/outbound.js";

export { createNoticeRoute, withinNoticeDeadline } from "./notice-route.js";
export type { NoticeContext } from "./notice-route.js";
export { readJsonBody } from "../http/bounded-body.js";
export { createFetchRoutes, type AuthorizeOrderAccess, type FetchRoutesOptions } from "./routes.js";
export type { FetchQrMaterial, FetchQrStore } from "./qr-store.js";
export type { SessionPhoneCounter, SessionPhoneObservation } from "./session-phones.js";

export type VerifyNoticeResult =
  | { readonly ok: true; readonly eventId: string; readonly body: string }
  | { readonly ok: false; readonly status: 401 | 413 };

/** A pey notice is a few hundred bytes; anything past this is refused before any work on it. */
const MAX_NOTICE_BYTES = 65_536;

/**
 * Verifies a Standard Webhooks signature over the bytes exactly as received, with the official
 * library and before anything reads the JSON. Any secret of the list may have signed it, which
 * lets a rotation overlap. Any failure, of any kind, is a 401: nothing lets an unsigned body through.
 */
export function verifyNotice(input: {
  readonly rawBody: Uint8Array;
  readonly headers: Readonly<Record<string, string>>;
  readonly secrets: readonly string[];
}): VerifyNoticeResult {
  if (input.rawBody.byteLength > MAX_NOTICE_BYTES) return { ok: false, status: 413 };
  // Header names are case-insensitive in HTTP; the library lowercases them too.
  const headers = Object.fromEntries(Object.entries(input.headers).map(([k, v]) => [k.toLowerCase(), v]));
  const eventId = headers["webhook-id"];
  const body = Buffer.from(input.rawBody);
  for (const secret of input.secrets) {
    try {
      // jsonParse: false — the signature is checked over the bytes; reading the JSON comes later.
      new Webhook(secret).verify(body, headers, { jsonParse: false });
      if (typeof eventId !== "string" || eventId === "") break;
      return { ok: true, eventId, body: body.toString("utf8") };
    } catch {
      // Not this secret; the next one may have signed it.
    }
  }
  return { ok: false, status: 401 };
}

/** The notice verifier for a list of secrets: what the orchestration receives as its port. */
export function createNoticeVerifier(secrets: readonly string[]): NoticeVerifierPort {
  return (input) => verifyNotice({ ...input, secrets });
}
