"use client";

import { useState } from "react";

export function OrderSupport({ orderId }: { readonly orderId: string }) {
  const [status, setStatus] = useState<"ready" | "sending" | "received" | "unavailable">("ready");
  const request = async () => {
    setStatus("sending");
    try {
      const response = await fetch(`/api/store/orders/${encodeURIComponent(orderId)}/support`, {
        method: "POST",
        mode: "same-origin",
        redirect: "error",
        cache: "no-store",
      });
      setStatus(response.status === 202 ? "received" : "unavailable");
    } catch {
      setStatus("unavailable");
    }
  };

  return (
    <>
      <button
        className="btn btn-soft"
        type="button"
        disabled={status === "sending" || status === "received"}
        onClick={() => void request()}
      >
        Registrar una aclaración
      </button>
      <p role="status">
        {status === "received" ? "Recibimos tu solicitud." : null}
        {status === "unavailable" ? "No se registró la solicitud. Puedes escribirnos por correo." : null}
      </p>
    </>
  );
}
