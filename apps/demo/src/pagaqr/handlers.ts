import "server-only";
import type { Payments } from "./compose";
import { unavailableResponse, type PaymentsLoader } from "./loader";

type OrderContext = { readonly params: Promise<{ readonly orderId: string }> };

/** The payment route handlers Next mounts: each one waits for the composition, or answers 503 without it. */
export function createPaymentHandlers(loader: PaymentsLoader<Payments>) {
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
    charge: (request: Request) => withPayments((p) => p.charge(request)),
    status: async (request: Request, context: OrderContext) => {
      const { orderId } = await context.params;
      return withPayments((p) => p.status(request, orderId));
    },
    qr: async (request: Request, context: OrderContext) => {
      const { orderId } = await context.params;
      return withPayments((p) => p.qr(request, orderId));
    },
    notice: (request: Request) => withPayments((p) => p.notice(request)),
  };
}
