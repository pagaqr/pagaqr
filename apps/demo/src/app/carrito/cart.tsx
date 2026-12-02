"use client";

import { useEffect, useState } from "react";
import { readCart, writeCart, type CartLine } from "../cart-storage";
import { CartLines, type CartProduct } from "./cart-lines";
import { submitOrder } from "./submit-order";

export type { CartProduct } from "./cart-lines";

export function Cart({ products }: { products: readonly CartProduct[] }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  useEffect(() => setLines(readCart()), []);

  const rows = lines.flatMap((line) => {
    const product = products.find((p) => p.id === line.productId);
    return product ? [{ ...line, product }] : [];
  });
  const update = (next: CartLine[]) => {
    setLines(next);
    writeCart(next);
  };

  if (rows.length === 0)
    return (
      <div className="empty">
        <p>Tu carrito está vacío.</p>
        <a className="btn" href="/#productos">
          Ver productos
        </a>
      </div>
    );

  const submit = async () => {
    setSending(true);
    setError("");
    const result = await submitOrder(fetch, rows);
    setSending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    update([]);
    window.location.assign(`/pedido/${encodeURIComponent(result.orderId)}`);
  };

  return (
    <>
      <CartLines
        rows={rows}
        onQuantity={(productId, quantity) =>
          update(lines.map((l) => (l.productId === productId ? { productId, quantity } : l)))
        }
        onRemove={(productId) => update(lines.filter((l) => l.productId !== productId))}
      />
      <p className="note">El total final lo calcula la tienda al crear tu pedido.</p>
      <div className="actions">
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : null}
        <button type="button" className="btn-solid" disabled={sending} onClick={() => void submit()}>
          {sending ? "Creando pedido…" : "Crear pedido"}
        </button>
      </div>
    </>
  );
}
