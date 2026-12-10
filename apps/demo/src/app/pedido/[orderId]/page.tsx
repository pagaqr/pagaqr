import { PagaqrCheckout } from "@pagaqr/checkout-react";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { systemClock } from "pagaqr";
import { checkoutPropsFor } from "../../../pagaqr/checkout-props";
import { configuredStoreOrigin } from "../../../pagaqr/origin";
import { getPrivacyNotice } from "../../../pagaqr/privacy-notice";
import { orderRepository } from "../../../store/instance";
import { formatMXN } from "../../../store/money";
import { buyerCookieName, isBuyerSession, ownsOrder } from "../../../store/buyer-session";
import { toOrderId } from "../../../store/order-id";
import { PAYMENT_SUMMARY_NOTICE_VERSION } from "../../../store/payment-summary";
import { storeTerms } from "../../../store/store-terms";
import { OrderSupport } from "./order-support";
import { PaymentSummaryOption } from "./payment-summary-option";

export const dynamic = "force-dynamic";

export default async function OrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const id = toOrderId((await params).orderId);
  if (!id) notFound();
  const secure = configuredStoreOrigin()?.startsWith("https:") === true;
  const session = (await cookies()).get(buyerCookieName(secure))?.value;
  // Another session's order answers exactly like one that does not exist.
  if (!isBuyerSession(session) || !ownsOrder(await orderRepository.ownerOf(id), session)) notFound();
  const order = await orderRepository.get(id);
  if (!order) notFound();
  const checkout = checkoutPropsFor(order);
  const offerSummary = checkout && !order.cancelled;
  // A paid order keeps the terms its buyer accepted, whatever the store offers today.
  const delivery = order.acceptance?.deliveryTerms ?? storeTerms()?.delivery;
  const contact = getPrivacyNotice()?.contact;
  if (checkout) {
    await orderRepository.recordPrivacyNotice(
      order.id,
      checkout.phonePrivacyNotice.version,
      systemClock.now(),
    );
  }
  if (offerSummary) {
    await orderRepository.recordPrivacyNotice(order.id, PAYMENT_SUMMARY_NOTICE_VERSION, systemClock.now());
  }
  return (
    <main className="container">
      <div className="page-title">
        <h1>Tu pedido</h1>
      </div>
      <section className="section panel">
        {order.cancelled ? <p className="status cancelled">Cancelado</p> : null}
        <table>
          <thead>
            <tr>
              <th>Producto</th>
              <th className="num">Cantidad</th>
              <th className="num">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line) => (
              <tr key={line.productId}>
                <td>{line.name}</td>
                <td className="num">{line.quantity}</td>
                <td className="num">{formatMXN(line.subtotalCentavos)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th colSpan={2}>Total</th>
              <td className="num">{formatMXN(order.totalCentavos)}</td>
            </tr>
          </tfoot>
        </table>
        <section aria-labelledby="condiciones-del-pedido">
          <h2 id="condiciones-del-pedido">Condiciones del pedido</h2>
          {delivery ? <p>{delivery}</p> : null}
          <p>El cobro por CoDi sí mueve dinero. La tienda no agrega cargos al total.</p>
          <OrderSupport orderId={order.id} />
          {contact ? (
            <p>
              <a href={`mailto:${contact}?subject=Aclaraci%C3%B3n%20de%20pedido`}>
                Solicitar una aclaración sobre el pedido
              </a>
            </p>
          ) : null}
        </section>
        {order.cancelled ? null : (
          <div data-slot="checkout">
            {checkout ? (
              <PagaqrCheckout {...checkout} />
            ) : (
              <p className="status">El pago en línea no está disponible por ahora.</p>
            )}
          </div>
        )}
        <a href={`/api/pagaqr/orders/${order.id}/timeline`}>Ver cronología del pago</a>
        {offerSummary ? (
          <PaymentSummaryOption orderId={order.id} noticeVersion={PAYMENT_SUMMARY_NOTICE_VERSION} />
        ) : null}
      </section>
    </main>
  );
}
