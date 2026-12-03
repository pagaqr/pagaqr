# Cobro real con la tienda de demo y su evidencia

> **Última actualización:** 2026-12-02

Demuestra un cobro CoDi de punta a punta con la tienda desplegada:
- el pedido se paga una sola vez;
- su rastro queda en la base;
- un aviso repetido no confirma dos veces.

Se corre primero con la cuenta de prueba de pey y después con la de producción.

## Antes de empezar

- La tienda está desplegada y pasó las comprobaciones de
  [desplegar la demo](desplegar-la-demo.md).
- El checkout del comprador está montado en la página del pedido.
- **Quién hace qué:**
  - Erasmo opera el Portal de pey;
  - una persona paga desde su celular;
  - la coordinación toma la evidencia de la base y de los logs.
- **Cómo se paga en la cuenta de prueba:** depende del mecanismo que ofrece pey en ese ambiente, y Erasmo lo confirma antes de la sesión. En producción paga la app de un banco con CoDi.

## El cobro

1. En el celular, abre la tienda, agrega un producto y crea el pedido.
2. **Por QR:** en la página del pedido, «Pagar con QR». Paga el QR con el mecanismo del ambiente.
3. **Por push:** crea otro pedido y elige «Recibir el cobro en mi celular». Escribe el número de quien paga y acepta en su app.
4. La página de cada pedido pasa a «Pagado»:
   - por el aviso, en segundos;
   - si el aviso se perdió, por el trabajo programado, a más tardar en un minuto.
5. Anota la hora de cada pago y el identificador de cada pedido, que es el final de la URL.

## La evidencia

Con la conexión de solo lectura de la base, para cada pedido:

```sql
-- Una sola confirmación por pedido, con su transacción y su monto en centavos.
SELECT order_id, transaction_id, amount, confirmed_at FROM pagaqr_confirmations WHERE order_id = '<pedido>';
-- El intento que la produjo, con su canal y su estado final.
SELECT attempt_id, channel, state, amount, created_at FROM pagaqr_attempts WHERE order_id = '<pedido>';
-- La entrega de la tienda, una sola vez.
SELECT order_id, version, total_centavos, fulfilled_at FROM store_orders WHERE order_id = '<pedido>';
```

| Qué se espera | Dónde |
| --- | --- |
| Exactamente una fila de confirmación por pedido, con el monto igual a `total_centavos` | `pagaqr_confirmations` |
| El intento en `paid` (o `fulfillment_queued`), con el canal que se usó | `pagaqr_attempts` |
| `fulfilled_at` con una sola hora, posterior a la confirmación | `store_orders` |
| Ninguna llave, secreto, CLABE ni celular en los logs de la hora del pago | Logs de Vercel |

## El aviso repetido

1. **Reenvía el aviso de uno de los pagos.** Puede ser el reenvío del Portal de pey si lo ofrece. Si no, Erasmo reenvía el cuerpo y las cabeceras exactos que quedaron en la sonda de captura.
2. **Lo que se espera:**
   - la ruta responde con éxito;
   - `pagaqr_confirmations` sigue con una sola fila;
   - el pedido no se entrega de nuevo.
3. **Si el ambiente permite pagar dos veces el mismo cobro,** el segundo pago no confirma nada. Queda como incidencia, la lista de trabajo de la tienda:

   ```sql
   SELECT incident_id, transaction_id, reason, recorded_at FROM pagaqr_incidents WHERE transaction_id IS NOT NULL ORDER BY incident_id;
   ```

   El motivo esperado es `duplicate_payment`. La tienda devuelve ese dinero desde su banco y marca resuelta la incidencia.

## Registro

Por cada cobro se registran:
- la hora, el canal y el pedido;
- la salida de las tres consultas;
- el resultado del aviso repetido.

Ninguna captura de pantalla debe mostrar el celular completo ni la CLABE.
