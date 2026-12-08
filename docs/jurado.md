# Cómo hacer el pago de demostración

La demo cobra con el API de pey en su ambiente productivo, con la cuenta de
prueba que pey autorizó para la demo. El cobro es real: mueve **$0.01 MXN** y
corresponde a una demostración sin envío. Tu banco mostrará como titular a la
cuenta de prueba de pey.

Ten a la mano un celular con la app de tu banco y la opción de pagar con
CoDi. Abre la demo en una computadora u otra pantalla para escanear el QR.

1. Abre la [demo de PagaQR](https://pagaqr-demo.vercel.app/). Busca **Prueba
   de cobro**, el producto de un centavo, y selecciona **Agregar**.
2. Selecciona **Ir al carrito**. Verifica que haya una unidad y que el total sea
   **$0.01 MXN**. Selecciona **Crear pedido** y luego **Pagar con QR**.
3. En la app de tu banco, abre la opción CoDi y escanea el QR. Comprueba el
   importe y el destinatario que muestra la app. Autoriza el pago una vez.
4. Vuelve al pedido en la misma pestaña. Cuando se confirme, debe mostrar **Pagado**. Abre
   **Ver cronología del pago** para encontrar **Intento reservado**,
   **Cobro emitido** y **Pago confirmado**.

Si el banco confirmó la operación y el pedido sigue pendiente, conserva la
página abierta y evita pagar otra vez. Si el aviso de pey no llega, la tienda
consulta los movimientos de su cuenta cada minuto y marca el pedido cuando
encuentra el pago.

Si el producto, el QR o la confirmación no aparecen, escribe a
`pagarqr@gmail.com`. Indica la etapa en la que falló y el mensaje en
pantalla, sin adjuntar datos bancarios ni capturas con información personal.
