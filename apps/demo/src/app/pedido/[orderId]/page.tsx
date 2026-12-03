import { PagaqrCheckout } from "@pagaqr/checkout-react";
import { notFound } from "next/navigation";
import { orderRepository } from "../../../store/instance";
import { MERCHANT_NAME } from "../../../store/merchant";
import { formatMXN } from "../../../store/money";
import { toOrderId } from "../../../store/order-id";

export const dynamic = "force-dynamic";

export default async function OrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const id = toOrderId((await params).orderId);
  const order = id ? await orderRepository.get(id) : undefined;
  if (!order) notFound();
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
        {order.cancelled ? null : (
          <div data-slot="checkout">
            <PagaqrCheckout
              orderId={order.id}
              orderVersion={order.version}
              totalCentavos={order.totalCentavos}
              merchantName={MERCHANT_NAME}
            />
          </div>
        )}
      </section>
    </main>
  );
}
