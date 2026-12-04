import "server-only";
import { withinNoticeDeadline } from "pagaqr/fetch";
import type { Payments } from "./compose";
import { unavailableResponse, type PaymentsLoader } from "./loader";
import { serveOrderTimeline } from "./timeline";

type OrderContext = { readonly params: Promise<{ readonly orderId: string }> };

/** The answer to a method outside a route's contract: Next's own 405 carries neither Allow nor no-store. */
export const methodNotAllowed = (allow: string) => () =>
  Response.json(
    { error: "method_not_allowed" },
    { status: 405, headers: { Allow: allow, "Cache-Control": "private, no-store" } },
  );

/** The payment route handlers Next mounts: each one waits for the composition, or answers 503 without it. */
export function createPaymentHandlers(
  loader: PaymentsLoader<Payments>,
  noticeOptions?: Parameters<typeof withinNoticeDeadline>[2],
) {
  const withPayments = async (handle: (payments: Payments) => Promise<Response>): Promise<Response> => {
    let payments: Payments;
    try {
      payments = await loader.get();
    } catch (cause) {
      return unavailableResponse(cause);
    }
    return handle(payments);
  };
  return {
    charge: (request: Request) =>
      withPayments(async (payments) => {
        if (request.method === "POST") payments.logger.event("charge_requested", {});
        const response = await payments.charge(request);
        if (response.status === 400) payments.logger.event("charge_input_refused", {});
        if (response.status === 403) payments.logger.event("charge_origin_refused", {});
        return response;
      }),
    status: async (request: Request, context: OrderContext) => {
      const { orderId } = await context.params;
      return withPayments((p) => p.status(request, orderId));
    },
    qr: async (request: Request, context: OrderContext) => {
      const { orderId } = await context.params;
      return withPayments((p) => p.qr(request, orderId));
    },
    timeline: async (request: Request, context: OrderContext) => {
      const { orderId } = await context.params;
      return withPayments((p) =>
        serveOrderTimeline(request, orderId, p.sdk, p.authorizeOrderAccess, p.logger),
      );
    },
    notice: (request: Request) =>
      withinNoticeDeadline(
        request,
        (context) =>
          withPayments(async (payments) => {
            const response = await payments.notice(request, context);
            if (response.ok) payments.logger.event("notice_authenticated", {});
            return response;
          }),
        noticeOptions,
      ),
  };
}
