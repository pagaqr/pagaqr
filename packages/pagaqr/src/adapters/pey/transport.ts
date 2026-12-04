import { readBoundedBody } from "../http/bounded-body.js";

// Also covers an encoded QR image and a full page of account transactions.
const MAX_RESPONSE_BYTES = 512 * 1024;

export function bindPeyTransport(fetcher: typeof fetch): typeof fetch {
  return async (input, init) => {
    const response = await fetcher(input, { ...init, redirect: "error" });
    if (response.redirected || !response.ok) {
      void response.body?.cancel().catch(() => undefined);
      if (response.redirected) throw new Error("Unexpected pey redirect");
      return response;
    }
    if (!response.body) return response;
    const body = await readBoundedBody(response.body, MAX_RESPONSE_BYTES, init?.signal ?? undefined);
    if (!body.ok) throw new Error("Incomplete pey response");
    return new Response(body.bytes, { status: response.status, headers: response.headers });
  };
}
