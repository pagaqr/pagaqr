import type { PagaqrInboundPort } from "../../ports/inbound.js";

const PRIVATE = { "Cache-Control": "private, no-store" };

/**
 * The Fetch route for pey's payment notice. It hands the body to the notice path as the exact bytes
 * that arrived, because the signature covers those bytes; nothing reads the JSON before it is
 * verified. The answer is only a status: a 2xx once the decision is stored, never details.
 */
export function createNoticeRoute(pagaqr: Pick<PagaqrInboundPort, "handlePaymentNotice">) {
  return async function notice(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { ...PRIVATE, Allow: "POST" } });
    }
    const rawBody = new Uint8Array(await request.arrayBuffer());
    const headers = Object.fromEntries(request.headers);
    const answer = await pagaqr.handlePaymentNotice({ rawBody, headers });
    return new Response(null, { status: answer.status, headers: PRIVATE });
  };
}
