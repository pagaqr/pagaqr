import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CartCount } from "./cart-count";
import "@pagaqr/checkout-react/styles.css";
import "./globals.css";

export const metadata: Metadata = { title: "Tienda de demostración de PagaQR" };

// Every page renders per request: its scripts carry the nonce of that request's Content-Security-Policy.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-MX">
      <body>
        <header className="mainbar">
          <div className="container">
            <Link href="/" className="brand">
              Origen
            </Link>
            <nav className="nav" aria-label="Secciones">
              <Link href="/#cafe">Café</Link>
              <Link href="/#tueste">Tueste</Link>
              <Link href="/carrito" className="boxed">
                Carrito <CartCount />
              </Link>
            </nav>
          </div>
        </header>
        {children}
        <footer>
          <div className="container">
            Origen es una tienda inventada para probar cobros con PagaQR. Nada de lo que compres aquí se
            envía.
          </div>
        </footer>
      </body>
    </html>
  );
}
