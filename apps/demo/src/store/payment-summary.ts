import { systemClock } from "pagaqr";
import { buyerSessionHash, readBuyerSession } from "./buyer-session";
import { fromStore, isHttps } from "./http";
import { toOrderId } from "./order-id";
import { readJson } from "./order-input";
import type { OrderRepository } from "./order-repository";

export const PAYMENT_SUMMARY_NOTICE_VERSION = "resumen-de-pago.1";

const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const error = (name: string, status: number) =>
  Response.json({ error: name }, { status, headers: privateHeaders });

function acceptsSummary(body: unknown): boolean {
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  const { consent, noticeVersion, ...extra } = body as Record<string, unknown>;
  return !Object.keys(extra).length && consent === true && noticeVersion === PAYMENT_SUMMARY_NOTICE_VERSION;
}

export function createPaymentSummaryRoute(repository: OrderRepository) {
  return async (request: Request, context: { params: Promise<{ orderId: string }> }) => {
    if (!fromStore(request)) return error("forbidden", 403);
    const id = toOrderId((await context.params).orderId);
    const session = readBuyerSession(request.headers.get("cookie"), isHttps(request));
    if (!id || !session) return error("not_found", 404);
    if (!acceptsSummary(await readJson(request))) return error("invalid", 400);
    try {
      const summary = await repository.paymentSummary?.(
        id,
        buyerSessionHash(session),
        PAYMENT_SUMMARY_NOTICE_VERSION,
        systemClock.now(),
      );
      return summary ? Response.json(summary, { headers: privateHeaders }) : error("not_found", 404);
    } catch {
      return error("unavailable", 503);
    }
  };
}
