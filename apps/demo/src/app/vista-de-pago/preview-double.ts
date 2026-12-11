/**
 * A stand-in for the store's payment routes, used only by the development preview. Each
 * scenario fixes what the status route says and what a charge gets back, with the bodies the
 * real routes send.
 */

type Reply =
  | { readonly status: number; readonly body: unknown }
  | { readonly network: "down" }
  | { readonly status: number; readonly raw: string };

export interface Scenario {
  readonly label: string;
  readonly status: readonly Reply[];
  readonly charge: Reply;
  /** What the status route says once a charge was asked for, when that changes it. */
  readonly afterCharge?: Reply;
}

const minutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();
const state = (value: string, channel?: "qr" | "push"): Reply => ({
  status: 200,
  body: channel ? { state: value, channel } : { state: value },
});
const error = (status: number, code: string): Reply => ({ status, body: { error: code } });
const pending = state("pending");

export const SCENARIOS: readonly Scenario[] = [
  {
    label: "Elegir canal",
    status: [pending],
    charge: { status: 201, body: { kind: "qr", expiresAt: minutes(5) } },
  },
  {
    label: "QR esperando",
    status: [pending, state("charge_issued", "qr")],
    charge: { status: 201, body: { kind: "qr", expiresAt: minutes(4.5) } },
  },
  {
    label: "Celular esperando",
    status: [pending, state("charge_issued", "push")],
    charge: { status: 202, body: { kind: "push_sent", expiresAt: minutes(4.5) } },
  },
  {
    label: "Último minuto",
    status: [pending, state("charge_issued", "qr")],
    charge: { status: 201, body: { kind: "qr", expiresAt: minutes(1.1) } },
  },
  { label: "Preparando", status: [state("pending", "qr")], charge: error(409, "active_attempt") },
  {
    label: "Confirmando",
    status: [state("charge_uncertain", "qr")],
    charge: { status: 202, body: { kind: "uncertain", expiresAt: minutes(5) } },
  },
  { label: "Pagado", status: [state("paid")], charge: error(409, "order_already_paid") },
  {
    label: "Vencido",
    status: [state("expired"), pending],
    charge: { status: 201, body: { kind: "qr", expiresAt: minutes(5) } },
  },
  { label: "Cancelado", status: [state("cancelled")], charge: error(409, "order_cancelled") },
  { label: "Pedido cambió", status: [pending], charge: error(409, "order_changed") },
  { label: "Total no cobrable", status: [pending], charge: error(422, "invalid_total") },
  {
    label: "Pedido no encontrado",
    status: [error(404, "order_not_found")],
    charge: error(404, "order_not_found"),
  },
  { label: "Límite del celular", status: [pending], charge: error(429, "push_limit") },
  { label: "Límite de la tienda", status: [pending], charge: error(429, "store_limit") },
  {
    label: "Cobro rechazado",
    status: [pending],
    charge: error(502, "gateway_rejected"),
    afterCharge: state("expired"),
  },
  { label: "Cobros apagados", status: [pending], charge: error(503, "charges_disabled") },
  { label: "Solicitud inválida", status: [pending], charge: error(400, "invalid_request") },
  { label: "Origen rechazado", status: [pending], charge: error(403, "forbidden") },
  {
    label: "Servicio caído",
    status: [pending, state("charge_uncertain", "qr")],
    charge: error(503, "unavailable"),
  },
  { label: "Red caída", status: [pending, { network: "down" }], charge: { network: "down" } },
  { label: "Respuesta ilegible", status: [pending], charge: { status: 200, raw: "{no es json" } },
];

function answer(reply: Reply): Promise<Response> {
  if ("network" in reply) return Promise.reject(new TypeError("Failed to fetch"));
  const body = "raw" in reply ? reply.raw : JSON.stringify(reply.body);
  return Promise.resolve(
    new Response(body, {
      status: reply.status,
      headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
    }),
  );
}

/** A `fetch` for one scenario: status reads walk its list and stay on the last answer. */
export function scenarioFetch(scenario: Scenario): typeof fetch {
  let reads = 0;
  let charged = false;
  return (_input, init) => {
    if (init?.method === "POST") {
      charged = true;
      return answer(scenario.charge);
    }
    if (charged && scenario.afterCharge) return answer(scenario.afterCharge);
    const index = Math.min(reads++, scenario.status.length - 1);
    return answer(scenario.status[index] ?? { network: "down" });
  };
}
