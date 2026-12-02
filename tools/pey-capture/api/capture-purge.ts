import { createPurgeHandler } from "../src/purge.js";
import { capturePool, productionHost } from "../src/runtime.js";

let handler: ReturnType<typeof createPurgeHandler> | undefined;

export default {
  async fetch(request: Request): Promise<Response> {
    const host = productionHost(process.env);
    if (!host || new URL(request.url).hostname !== host) return new Response(null, { status: 404 });
    if (!handler) {
      try {
        const campaignId = process.env["CAPTURE_CAMPAIGN_ID"];
        const secret = process.env["CRON_SECRET"];
        const pool = capturePool(process.env);
        handler = createPurgeHandler(pool && campaignId && secret ? { pool, campaignId, secret } : undefined);
      } catch {
        return new Response(null, { status: 503 });
      }
    }
    return handler(request);
  },
};
