import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { orderRepository } from "../../../store/instance";
import { formatMXN } from "../../../store/money";
import { buyerCookieName, ownsOrder } from "../../../store/buyer-session";
import { toOrderId } from "../../../store/order-id";

export const dynamic = "force-dynamic";

export default async function OrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const id = toOrderId((await params).orderId);
  const order = id ? await orderRepository.get(id) : undefined;
  const secure = (await headers()).get("x-forwarded-proto") === "https";
  const session = (await cookies()).get(buyerCookieName(secure))?.value;
  // Another session's order answers exactly like one that does not exist.
  if (!order || !ownsOrder(await orderRepository.ownerOf(order.id), session)) notFound();
  return (
    <main className="container">
      <div className="page-title">
        <h1>Tu pedido</h1>
      </div>
      <section className="section panel">
        <p className={order.cancelled ? "status cancelled" : "status"}>
          {order.cancelled ? "Cancelado" : "Pago pendiente"}
        </p>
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
        {order.cancelled ? null : <div data-slot="checkout"></div>}
      </section>
    </main>
  );
}
