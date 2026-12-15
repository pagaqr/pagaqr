import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CartCount } from "./cart-count";
import "@pagaqr/checkout-react/styles.css";
import "./globals.css";

// A production store belongs to a real merchant: it never introduces itself as a demonstration.
const merchant = () =>
  process.env["PAGAQR_ENVIRONMENT"] === "production"
    ? (process.env["PAGAQR_MERCHANT_NAME"]?.trim() ?? "")
    : undefined;

export const generateMetadata = (): Metadata => ({
  title: merchant() ?? "Tienda de demostración de PagaQR",
});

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
            {merchant() ??
              "Origen es una tienda inventada para probar cobros con PagaQR. Nada de lo que compres aquí se envía."}
          </div>
        </footer>
      </body>
    </html>
  );
}
