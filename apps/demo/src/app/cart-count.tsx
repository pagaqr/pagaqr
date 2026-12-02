"use client";

import { useEffect, useState } from "react";
import { CART_CHANGED, cartCount } from "./cart-storage";

/** The number of pieces in the cart, next to the header link; hidden while the cart is empty. */
export function CartCount() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const refresh = () => setCount(cartCount());
    refresh();
    window.addEventListener(CART_CHANGED, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(CART_CHANGED, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  if (count === 0) return null;
  return (
    <span className="cart-count">
      ({count}
      <span className="visually-hidden"> {count === 1 ? "pieza" : "piezas"}</span>)
    </span>
  );
}
