"use client";

import { useState } from "react";
import { addToCart } from "./cart-storage";

export function AddToCart({ productId, name }: { productId: string; name: string }) {
  const [added, setAdded] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={`Agregar ${name} al carrito`}
        onClick={() => {
          addToCart(productId);
          setAdded(true);
        }}
      >
        {added ? "Agregado" : "Agregar"}
      </button>
      <span role="status" className="visually-hidden">
        {added ? "Agregado al carrito" : ""}
      </span>
    </>
  );
}
