import { createHash, timingSafeEqual } from "node:crypto";
import type { Pool } from "pg";
import { closeCampaign } from "./campaign.js";
import { CAPTURE_ID } from "./protocol.js";

export const PURGE_PATH = "/api/capture-purge";

export function createPurgeHandler(options?: {
  pool: Pool;
  campaignId: string;
  secret: string;
  clock?: () => number;
}): (request: Request) => Promise<Response> {
  const authDigest =
    options &&
    createHash("sha256")
      .update("Bearer " + options.secret)
      .digest();
  return async (request) => {
    if (!options || options.secret.length < 32 || !CAPTURE_ID.test(options.campaignId) || !authDigest)
      return new Response(null, { status: 503 });
    if (new URL(request.url).pathname !== PURGE_PATH) return new Response(null, { status: 404 });
    if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
    const provided = createHash("sha256")
      .update(request.headers.get("authorization") ?? "")
      .digest();
    if (!timingSafeEqual(authDigest, provided)) return new Response(null, { status: 401 });
    try {
      const outcome = await closeCampaign(options.pool, options.campaignId, "expired", options.clock);
      return new Response(null, { status: outcome === "missing" ? 503 : 204 });
    } catch {
      return new Response(null, { status: 503 });
    }
  };
}
