import "server-only";
import type { LoggerPort, OrderTimelineEntry, OrderTimelineKind, PagaqrInboundPort } from "pagaqr";
import type { AuthorizeOrderAccess } from "pagaqr/fetch";
import { formatMXN } from "../store/money";
import { toOrderId } from "../store/order-id";
import { unavailableResponse } from "./loader";

const NO_STORE = { "Cache-Control": "private, no-store" };
const LABELS: Readonly<Record<OrderTimelineKind, string>> = {
  attempt_reserved: "Intento reservado",
  charge_issued: "Cobro emitido",
  charge_uncertain: "Cobro incierto",
  charge_failed: "Cobro fallido",
  attempt_cancelled: "Intento cancelado",
  attempt_expired: "Intento vencido",
  payment_confirmed: "Pago confirmado",
  incident_recorded: "Incidencia registrada",
  fulfillment_queued: "En cola de entrega",
  fulfillment_acknowledged: "Entrega acusada",
  incident_resolved: "Incidencia resuelta",
};

const notFound = () => Response.json({ error: "order_not_found" }, { status: 404, headers: NO_STORE });

function text(entries: readonly OrderTimelineEntry[]): string {
  const lines = entries.map(({ kind, occurredAt, channel, amount, orderVersion, reason }) =>
    [
      occurredAt.toISOString(),
      LABELS[kind],
      channel === null ? null : channel === "qr" ? "QR" : "Celular",
      amount === null ? null : `${formatMXN(amount)} MXN`,
      orderVersion === null ? null : `versión ${String(orderVersion)}`,
      reason,
    ]
      .filter((part) => part !== null)
      .join(" · "),
  );
  return [
    "Cronología del pedido",
    "",
    ...(lines.length ? lines : ["Aún no hay movimientos de pago."]),
    "",
  ].join("\n");
}

export async function serveOrderTimeline(
  request: Request,
  id: string,
  sdk: Pick<PagaqrInboundPort, "getOrderTimeline">,
  authorizeOrderAccess: AuthorizeOrderAccess,
  logger?: LoggerPort,
): Promise<Response> {
  const orderId = toOrderId(id);
  try {
    if (!orderId || !(await authorizeOrderAccess(request, orderId))) {
      logger?.event("order_access_denied", {});
      return notFound();
    }
    const entries = await sdk.getOrderTimeline(orderId);
    return new Response(text(entries), {
      headers: {
        ...NO_STORE,
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (cause) {
    return unavailableResponse(cause);
  }
}
