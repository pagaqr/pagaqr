import { notFound } from "next/navigation";
import { PaymentPreview } from "./preview";

export const metadata = { title: "Vista de pago" };

/** Development only: the checkout against a stand-in for the payment routes, one scenario at a time. */
export default function PaymentPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="container">
      <div className="page-title">
        <h1>Vista de pago</h1>
      </div>
      <section className="section">
        <PaymentPreview />
      </section>
    </main>
  );
}
