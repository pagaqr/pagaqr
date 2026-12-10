"use client";

import { useState } from "react";

export function PaymentSummaryOption({
  orderId,
  noticeVersion,
}: {
  readonly orderId: string;
  readonly noticeVersion: string;
}) {
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<"ready" | "pending" | "done" | "unavailable">("ready");

  async function download() {
    if (!consent) return;
    setStatus("pending");
    try {
      const response = await fetch(`/api/store/orders/${encodeURIComponent(orderId)}/payment-summary`, {
        method: "POST",
        mode: "same-origin",
        redirect: "error",
        cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ consent, noticeVersion }),
      });
      if (!response.ok) throw new Error("Payment summary unavailable");
      const url = URL.createObjectURL(await response.blob());
      try {
        const link = document.createElement("a");
        link.href = url;
        link.download = "resumen-de-pago.json";
        link.click();
      } finally {
        URL.revokeObjectURL(url);
      }
      setConsent(false);
      setStatus("done");
    } catch {
      setStatus("unavailable");
    }
  }

  return (
    <section aria-labelledby="resumen-de-pago" data-payment-summary-notice-version={noticeVersion}>
      <details className="order-more">
        <summary>
          <h2 id="resumen-de-pago">Resumen opcional de pago</h2>
        </summary>
        <p>Usamos la fecha y el importe que confirmó pey para preparar un archivo para tu uso personal.</p>
        <p>Está disponible después de pagar. Tu elección no cambia el pedido ni condiciona el cobro.</p>
        <p>
          <a href="/privacidad">Consulta el aviso de privacidad integral</a>.
        </p>
        <label className="order-consent">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          Acepto el uso de estos datos para generar mi resumen.
        </label>
        <button
          className="btn btn-soft"
          type="button"
          disabled={!consent || status === "pending"}
          onClick={() => void download()}
        >
          Descargar resumen
        </button>
        <p role="status">
          {status === "done" ? "Resumen generado." : null}
          {status === "unavailable" ? "El resumen todavía no está disponible." : null}
        </p>
      </details>
    </section>
  );
}
