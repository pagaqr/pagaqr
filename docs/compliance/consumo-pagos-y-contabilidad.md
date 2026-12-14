# Consumo, CoDi y contabilidad

## Términos y reclamaciones

Antes de cobrar, publica identidad, domicilio, teléfono y canal de
reclamaciones. Informa características y cantidades, entrega, plazos,
restricciones, devoluciones y formas de pago. Presenta el total visible con
impuestos, comisiones y cargos antes de elegir el medio. Permite revisar
artículos y cantidades, evita extras sin consentimiento y respeta la
decisión sobre publicidad. Verifica la oferta, protege a compradores
vulnerables y conserva lo aceptado y el medio de entrega. Identifica la
operación y verifica al comprador por medios proporcionados. [LFPC, arts.
7, párr. 1, 7 Bis, párr. 2, 10, párr. 2, 32, párr. 1, 76 Bis, frs. III–VII, y
76 Bis 1, frs. I, VI–VII](responsabilidad-compartida.md#textos-de-referencia).

Registra reclamación, pedido, soporte y resolución. Evalúa reposición o
devolución por cantidad faltante, producto distinto o demás supuestos
aplicables. Documenta la forma de pago original o la aceptación de otra.
Si procede bonificación, conserva cálculo, evidencia y pago, con mínimo
del 20 % del precio pagado bajo el art. 92 Ter. La bonificación puede
considerarse al determinar daños y perjuicios. Entrega comprobante para
que el comprador pueda exigir la bonificación cuando aplique. [LFPC, arts. 92, frs. I,
II y IV y párrafo sobre forma de pago, y 92 Ter, párrs. 1–3](responsabilidad-compartida.md#textos-de-referencia).

Ante un segundo abono, consulta `listIncidents` y coteja la transacción
real con el banco. Aprueba la devolución y opera una transferencia
separada con importe, beneficiario autorizado y referencia. Conserva la
confirmación original, el comprobante de devolución y su autorización.
Usa `resolveIncident` tras ejecutar y verificar la resolución
(`packages/pagaqr/src/ports/inbound.ts:73`).

Exhibe el monto total, con impuestos y otros cargos aplicables, antes
de que el comprador inicie el cobro. Deja revisar artículos, cantidades
y total de la foto del servidor y permite corregir el carrito antes
del pago. Guarda el importe en centavos y la versión del pedido para
cotejar el resultado. La página de referencia comprueba el detalle y
el total antes del checkout
(`apps/demo/test/integration/order-page.test.ts:60`).
[LFPC, arts. 7 Bis, párrs. 1–2, y 76 Bis 1, fr. II](responsabilidad-compartida.md#textos-de-referencia).

## Uso de CoDi y conciliación bancaria

La tienda solicita el cobro con su cuenta. pey genera el Mensaje de Cobro
mediante su integración con el participante. El SDK muestra el QR recibido.
Conserva la carga íntegra del proveedor y su asociación al intento, sin
sustituir imagen ni carga con una generada a partir de los datos del pedido.
El adaptador envía la referencia del intento como `concept` y, en `numRef`, un
número aleatorio de siete dígitos por intento, sin datos personales, que no se
usa para cotejar.
La vigencia local del intento se contrasta con la vigencia efectiva del
mensaje y pide a pey evidencia del registro o certificación de su generador.
Coteja el mapeo real de ambas referencias y usa un concepto sin datos
personales. (`packages/pagaqr/src/adapters/pey/index.ts:141`,
`packages/pagaqr/src/adapters/fetch/routes.ts:230`.)
[Circulares 13/2017, regla 2.ª, frs. II Ter y IX Bis, y 14/2017,
reglas 2.ª, fr. XXX Bis, y 9.ª Bis, fr. III, inc. d, y fr. IV,
inc. c, nums. 2–3](responsabilidad-compartida.md#textos-de-referencia).

Concilia por cuenta e importe con `reconcile`
(`packages/pagaqr/src/ports/inbound.ts:61`) y cruza con el estado de cuenta y
los identificadores bancarios. Para el CEP reúne fecha, clave de rastreo o
referencia numérica, bancos emisor y receptor, cuenta beneficiaria y monto
liquidado. Consulta el [CEP de Banco de México](https://www.banxico.org.mx/cep/)
o solicita datos faltantes al participante. Guarda el resultado con acceso
restringido. Indica al comprador el canal de su banco para reportar una
solicitud no reconocida o monto mayor. El participante acredita el reporte
y sus notificaciones al Administrador cuando corresponda. El comercio
puede recibir monto, estado y referencias, y los datos bancarios que se
habiliten al beneficiario autorizado. Custodia esos datos fuera de vistas
públicas, logs y asistentes. Una devolución tiene referencia
propia y la orden liquidada conserva su firmeza.
[14/2017, reglas 2.ª, frs. IX y XV, 9.ª Bis, fr. V, incs. h–i, y
85.ª, párr. 3, frs. II y V. LRITF, art. 73, párr. 1. LIC, art. 142,
párr. 1. LSP, arts. 1 y 11](responsabilidad-compartida.md#textos-de-referencia).

## Comprobante, contabilidad y CFDI

Entrega comprobante de la operación al comprador. Usa
`exportOrderEvidence(pool, orderId, authorize)` para ligar confirmación, pedido, referencia,
monto en centavos, fecha e incidencias con el asiento y el soporte bancario.
Revisa operaciones omitidas o duplicadas, relaciona los registros con
acumulados, cuentas y estados financieros y conserva la conciliación.
[LFPC, arts. 12 y 92 Ter, párr. 3. Código de Comercio, art. 33, incs. a–e.
CFF, art. 28, fr. III](responsabilidad-compartida.md#textos-de-referencia).

La tienda lleva el timbrado en su sistema fiscal. Emite CFDI de ingreso y, si
procede, complemento de pago y CFDI de egreso por devolución, descuento o
bonificación. Vincula el egreso con el comprobante original y su justificación.
Pon a disposición el XML timbrado y su representación impresa cuando se
solicite. Conserva asiento, XML, folio, comprobante de pago y devolución y
soporte fiscal disponible. El plazo general es de cinco años. Antes de
suprimir aplica el cómputo y las salvedades del
[cuadro por finalidad](inventario-de-datos.md#plazos-por-finalidad).
[CFF, arts. 29 y 30, reforma DOF 09-04-2026](https://www.diputados.gob.mx/LeyesBiblio/pdf/CFF.pdf#page=61).

## Entrega de soporte fiscal

Ante un requerimiento autorizado, identifica la operación y localiza el
asiento, CFDI y comprobantes relacionados con el expediente del SDK.
Conserva referencia a la versión exportada y verifica su huella. Entrega
por el canal oficial del requerimiento y conserva registro de qué se
entregó, cuándo y con qué autorización. La tienda resguarda el expediente
completo y los plazos aplicables a esos originales.
[CFF, art. 30, párr. 1](responsabilidad-compartida.md#textos-de-referencia).

## Revisión de una devolución

En la demo, el operador puede registrar una solicitud sobre un pedido
confirmado mediante `createRefundReview(connection).request`. Prepara el
esquema con `db:prepare`. El dueño de la base concede ejecución de
`store_request_refund(uuid,text,timestamptz,bigint)` a la identidad que solicita y
de `store_approve_refund(uuid,timestamptz)` y
`store_record_refund_result(uuid,timestamptz,text,uuid)` a la que aprueba y
registra el resultado. Usa sesiones nominales de Postgres y conserva el
rol web separado. Concede lectura del registro solo a las personas que
revisan el expediente.

La revisión guarda el pedido, las identidades y horas de cada paso, y una
referencia opaca al comprobante de resolución. Verifica una sola resolución
en el registro antes de dar por cerrado el caso. La devolución se transfiere
por el medio autorizado de la operación comercial, con el comprobante de
egreso a cargo de la tienda.

### Revisión previa al cobro

Una tienda que aplique evaluación de riesgo puede suministrar
`StoreSide.authorizePaymentRisk` al componer sus pagos. Evalúa la foto vigente
bajo el candado de la reserva y registra la decisión con el cliente
transaccional que recibe. Devuelve `false` para retener la versión, sin
solicitar el cobro. La tienda administra su política y el canal de revisión
para sus operadores. Limita el registro a pedido, versión, fecha y
resultado, sin copiar el celular, datos bancarios o el cuerpo del aviso.

`exportOrderLedger` entrega el asiento de venta y, si la revisión cerró como
`returned`, la reversión por el monto aprobado. Ambos apuntan a la misma
transacción y a referencias separadas del comprobante. El integrador vincula
la cuenta y el comprobante de venta con UUID de su sistema contable y
verifica la autorización sobre ese pedido antes de exportar.

El operador usa `recordLedgerSource` una sola vez por pedido confirmado.
Concede al rol contable lectura e inserción de las referencias. Reserva la
escritura de identidad y fecha al valor por defecto de Postgres. Una petición
posterior no sustituye la cuenta ni el comprobante ya ligados. Usa una
referencia por egreso individual, con su conciliación externa si forma parte
de un lote.

### Expediente de reclamación

Prepara el esquema con `db:prepare`. En la tienda de referencia,
`createConsumerClaims(connection)` abre el expediente sobre un pedido
pagado, con la oferta aceptada y la referencia contable de su comprobante.
Registra el supuesto de cantidad insuficiente, producto distinto u otro
caso legal. Para el último, conserva una referencia al fundamento en el
expediente de la tienda. Vincula la evidencia con referencias opacas.
[LFPC, art. 92, frs. I, II y IV, reforma DOF 12-12-2025](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPC.pdf#page=38).

Concede ejecución de `store_open_consumer_claim` a recepción y de
`store_decide_consumer_claim` y `store_resolve_consumer_claim` a revisión.
El dueño concede `SELECT` de `store_consumer_claims` a las identidades
autorizadas para consultar el expediente. Usa sesiones nominales separadas
del rol web. El expediente conserva la elección de reposición o devolución.
Al aprobar la reclamación, exige al menos 20 % del precio pagado, redondeado
hacia arriba al centavo.

La base pone un tope a lo compensado por pedido. Al aprobar una reclamación o
un reembolso ordinario, los reembolsos no pasan de lo cobrado. Reembolsos y
bonificaciones juntos no pasan del 120 %, redondeado igual que el mínimo. Bloquea
el pedido para que dos aprobaciones simultáneas no se salten el tope, y rechaza
el aislamiento `REPEATABLE READ`, que ocultaría la aprobación que esperó.
Rechazar una reclamación siempre es posible, y se pueden abrir y registrar más
aunque el pedido esté en el tope.

Registra el comprobante de resolución después de
entregar la reposición o confirmar la devolución y la bonificación. La tienda
conserva el recibo accesible por la referencia y realiza los pagos de la
resolución por su canal autorizado.
Ante el supuesto de la fracción I detectado por Profeco, coteja el recibo
con el día de la detección antes de hacer efectiva la bonificación.
[LFPC, art. 92 Ter, párrs. 1 y 3](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPC.pdf#page=38).
