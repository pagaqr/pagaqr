# Controles observados en la tienda de referencia

Corte del 4 de diciembre de 2026, árbol `b75c394`. La demo permite
comprobar la integración con datos sintéticos. El ejercicio usa el
simulador de pey y PostgreSQL de prueba. Reúne el SHA, nombre del caso
y resultado antes de adoptar un control en otro entorno.

- [Pedido y datos del comprador](#pedido-y-datos-del-comprador)
- [Perímetro, registro y atención de señales](#perímetro-registro-y-atención-de-señales)
- [Recuperación y expediente](#recuperación-y-expediente)
- [Revisión de medidas y brechas](#revisión-de-medidas-y-brechas)

## Pedido y datos del comprador

La página muestra artículos, cantidades y total de la foto que toma el
servidor. Mantén este paso visible antes de iniciar el pago y ofrece
un medio para corregir el carrito. Cubre el cambio de cantidad en el
checkout de tu integración. La prueba de la página
comprueba las líneas, el total y el pedido entregado al checkout
(`apps/demo/test/integration/order-page.test.ts:60`, `:104`).
Consulta [Términos, reclamaciones y monto](consumo-pagos-y-contabilidad.md#términos-y-reclamaciones).

El aviso enlaza a la versión integral antes del celular y ofrece QR
sin recabar el número. La demo muestra el canal de privacidad. El
operador conserva fecha y versión de puesta a disposición y documenta
aparte la manifestación que proceda. Coteja la aparición del canal,
el aviso previo y la constancia
(`apps/demo/test/integration/order-page.test.ts:82`, `:90`).
En la modalidad de push, el número sirve para solicitar el mensaje a
pey. La persistencia temporal usa una huella para los topes y la purga
por ventana. El registro de diagnóstico filtra campos y enmascara
contacto. Mantén el contacto completo fuera de rastro, exportaciones,
colectores y pantalla administrativa si su uso carece de finalidad
(`packages/pagaqr/test/unit/logger.test.ts:75`, `:128`,
`packages/postgres/test/integration/retention.test.ts:7`).
[LFPDPPP, arts. 7, párr. 4, 12 y 15, frs. IV–V](responsabilidad-compartida.md#textos-de-referencia).

## Perímetro, registro y atención de señales

La demo rechaza cuerpos de pedido fuera de las cotas y conserva una
plaza mientras el trabajo de un aviso sigue en curso. El SDK entrega
`nosniff` también en los pedidos que oculta. El perfil desplegado exige
verificar certificado y nombre de PostgreSQL, incluso con cuenta pey
de prueba. Verifica esos controles al cambiar adaptador, autenticación
o destino. Repite el exceso de cuerpo, el plazo, el 404 uniforme y la
URL de base sin verificación en el entorno aislado
(`apps/demo/test/integration/order-body.test.ts:8`,
`packages/pagaqr/test/integration/notice-http.test.ts:41`,
`packages/postgres/test/integration/fetch-routes.test.ts:1136`,
`apps/demo/test/integration/payment-config.test.ts:180`).

La demo pública pone su propio perímetro: una regla del Firewall de Vercel
limita a cada IP a 20 peticiones POST de pedido o cobro cada 10 minutos, y el
cupo global de 3000 cobros por hora queda como respaldo
(`apps/demo/src/pagaqr/compose.ts`). El SDK deja ese límite a la tienda
([matriz de riesgos](../security/matriz-de-riesgos.md), cupos de celular y comercio). Repite una
ráfaga de peticiones inválidas y comprueba el 429 del borde.

Los sucesos del aviso, del cobro, del cron y del filtro de acceso se
recolectan en el montaje. Por ejemplo, el rechazo de entrada y la
autenticación del aviso se comprueban en
`apps/demo/test/postgres/payment-routes.test.ts:381`. La demo separa
la salida normal de las alertas de revisión y críticas
(`apps/demo/src/pagaqr/telemetry.ts:16`,
`apps/demo/test/integration/security-telemetry.test.ts:5`).
El operador de aplicación revisa señales en el colector restringido.
Inspecciona evento, hora, componente y estado, y conserva el motivo y
la respuesta. Escala discrepancias de confirmaciones, fallos sostenidos
del receptor y pagos incidentados al responsable de operación. Envía al
colector únicamente campos permitidos. Para retención, acceso y cotejo
consulta el [inventario de registros](../security/inventario-de-registros.md).
Conserva evidencia separada del colector, ventana y ruta de alerta
que hayas configurado en producción.

## Recuperación y expediente

En el ensayo, el almacén falla, el cobro nuevo se detiene y la llave
anterior deja de autenticar. Una copia aislada e íntegra conserva el
pedido pagado, el acuse de entrega y el expediente. Se exige aprobación
para restaurar y la tienda vuelve a cobrar sin repetir el pedido pagado
(`packages/postgres/test/integration/recovery-drill.test.ts:14`).
Ejercita el procedimiento en un destino desechable con tus permisos y
coteja estado, confirmación y entrega antes de reabrir. La integridad de
ese ejercicio es local. Verifica por separado la frecuencia, cifrado y
aislamiento de tus respaldos gestionados.
[Procedimiento de recuperación](../runbooks/recuperar-pagos.md).

Exporta por pedido, con autorización, y coteja la huella antes de
custodiar la constancia. Conserva acceso a la versión íntegra y a los
originales aplicables según su finalidad. Si un pago se obtuvo por
conciliación o se recibió una reentrega, conserva la distinción en el
expediente. Para alterar un dato operativo, registra una corrección
vinculada y preserva el original aplicable. La prueba de exportación
coteja el recibo original y su huella aunque llegue otra entrega
(`packages/postgres/test/integration/payment-notice.test.ts:342`).
El rechazo de firma adulterada se comprueba en
`packages/postgres/test/integration/notice-answers.test.ts:106`, `:117`.
[Custodia, acceso y plazos](conservacion-y-expediente.md).
[Código de Comercio, arts. 38, 49, 93, párr. 1, 95 Bis 2 y 97, fr. IV,
y CFF, art. 30, párr. 2](responsabilidad-compartida.md#textos-de-referencia).

## Revisión de medidas y brechas

| Observación en la demo | Medida vigente y comprobación pendiente |
| --- | --- |
| La huella del celular se vincula al intento. Exposición o conservación excesiva afectaría a quienes eligen push. | Cota en Postgres y ventana de purga. Operación comprueba salida de colectores, copia y restauración al cambiar de destino. |
| La constancia y el evento estaban separados. El vínculo nuevo permite atribuir al asiento solo la huella de su recibo. | Migración y exportación. Se revisó la clasificación, la ausencia de cuerpo crudo y los nulos históricos al cambiar el esquema. `packages/postgres/test/integration/migrations.test.ts:260`. |
| Un pago podía conservar el diagnóstico de una observación discrepante y entrar a devolución después de confirmar. | El filtro usa la transacción antes de paginar. Al cambiar la cola, verifica que otra transacción legítima siga visible. `packages/postgres/test/integration/payment-notice.test.ts:230`. |
| El uso de la plataforma puede extender la conservación en logs o copias. | Verifica retención y acceso efectivos antes de exportar evidencia operativa. El responsable de la cuenta guarda las constancias del plano administrado. |

Revisa estos casos antes de promover el checkout o modificar finalidades,
datos, proveedores o permisos. Actualiza inventario, medidas, prueba y
responsable de la evidencia afectada. Asienta la brecha, su tratamiento y
la fecha de revisión. El equipo de integración corrige el control local
y el operador comprueba los servicios de la tienda.
[Reglamento de la LFPDPPP, art. 61, frs. III, V–VII, y art. 62, frs. I–II](responsabilidad-compartida.md#textos-de-referencia).

### Ejercicio de clasificación

La pérdida de acceso al expediente en el ensayo se trata como afectación a
disponibilidad. Antes de declararla destrucción, compara la copia y la
huella de la evidencia. Un cuerpo alterado que la firma rechaza es una
señal de integridad. Antes de notificar un daño a datos, confirma si
algún asiento cambió y delimita el alcance. En el expediente de escritorio
anota naturaleza e impacto, qué originales conservaste, cuál fue la
medida correctiva, la evidencia de recuperación y el contacto efectivo
publicado en el aviso. Revisa estos campos en el
[procedimiento de vulneraciones](privacidad-del-checkout.md#vulneraciones).
La notificación al titular corresponde a un hecho real confirmado.
[Reglamento de la LFPDPPP, art. 63, frs. I y IV, y art. 65, frs. I, IV y V](responsabilidad-compartida.md#textos-de-referencia).

Como ejercicio de escritorio, registra la indisponibilidad simulada del
almacén como naturaleza del evento y cita el contraste de su estado.
Anota como acción inmediata detener nuevos cobros, y como condición de
reapertura el cotejo de confirmación, entrega y acuse. Para consultar el
resultado usa el canal de privacidad que publica la demo. Rotula el caso
como ejercicio y guarda la revisión sin enviar comunicaciones externas.

## Medidas comprobadas en un recorrido local

La prueba de referencia usa el checkout de la demo, PostgreSQL
desechable de Compose, Chromium y un simulador de pey en loopback. La
hoja se aplica a ese ambiente sintético. Los controles de Vercel, Neon,
el banco y la cuenta pey tienen evidencia operativa separada.

| Medida | Resultado que se comprueba | Responsable de seguimiento |
| --- | --- | --- |
| Aviso, finalidad y opción de limitar el uso | El aviso integral y la versión se muestran antes del campo de celular, con medio de contacto. El pedido sale por QR sin celular. La prueba de la página contrasta qué se presenta y su constancia (`apps/demo/test/integration/order-page.test.ts:82`, `:90`). | Integración de la tienda |
| Sesión y alcance | El pedido se protege por sesión. El pedido ajeno y el inexistente devuelven el mismo 404. El alcance observado comprende un pedido sintético y su sesión. `apps/demo/test/integration/buyer-session.test.ts:141`. | Operación de aplicación |
| Finalidad y plazo | La huella temporal sirve para los topes del push. Conserva confirmaciones y rastro con el plazo aplicable. La prueba de retención elimina huellas vencidas sin reabrir el cobro. `packages/postgres/test/integration/retention.test.ts:7`. | Operación de base y privacidad |
| Disponibilidad e integridad | Si la consulta al proveedor falla, conserva el pago sin confirmar. Tras volver a obtener evidencia válida, acepta el aviso o su reentrega y conserva una confirmación y una orden de entrega. El expediente se exporta con huella. `packages/postgres/test/integration/payment-notice.test.ts:342`. | Operación y custodia |
| Diagnóstico y estación | Un caso sintético hace llegar un rechazo al logger. Verifica ausencia de centinelas nombrados, campos del evento y alerta separada. Ejecuta en una estación de pruebas con navegador y servicios aislados. `apps/demo/test/integration/security-telemetry.test.ts:5`. | Operación y soporte |

El análisis del corte separa la huella vinculable al comprador, la
evidencia financiera del pedido y los datos de diagnóstico. Ante pérdida
de disponibilidad, preservar la confirmación y una sola entrega reduce
el riesgo de repetir un cobro. Ante una consulta indebida, la opacidad
reduce la señal sobre el pedido y se revisa cualquier evento de acceso
fuera de sesión. Se contrastó la medida de integridad frente a la brecha
anterior en la atribución del recibo, con el vínculo de la migración 010.
La revisión aplica la finalidad declarada, el volumen sintético observado
y los límites de registro. Al ampliar el número de titulares o cambiar el
destino de datos, repite la revisión y define medidas administrativas,
técnicas y físicas con los responsables de la cuenta y de la estación.
[Inventario y plazos](inventario-de-datos.md)
· [LFPDPPP, arts. 18, párrs. 1–2, y 58, frs. IV y XI; Reglamento,
arts. 57 y 60, párr. 1, frs. I, III–IV, y párr. 2, frs. I, II y IV](responsabilidad-compartida.md#textos-de-referencia).

## Ejercicio local de incidente y recuperación

En la demo aislada, una consulta fallida al simulador se trató como
pérdida de disponibilidad de la evidencia. Se preservó el pedido sin
confirmación ni entrega hasta volver a comprobar el pago. El criterio de
reapertura exigió una confirmación, una entrega y el expediente con
huella, incluso tras repetir el aviso. El segundo supuesto de ejercicio
fue acceso de otra sesión. Su 404 se comprobó frente a un pedido ausente
y se registró el límite de esa decisión de alcance. Las medidas revisadas
para ambos casos son distintas: exigir evidencia para confirmar en el
primero y verificar la opacidad y el acceso en el segundo.

El triaje coteja hora, origen, afectación y resultado y conserva la
cronología y su huella bajo custodia del responsable del ejercicio.
Operación recibe un parte sintético. Una segunda función revisa el
borrador de actualización de recuperación dentro del ejercicio. El
responsable de seguridad documenta si corresponde divulgar; los mensajes
del ejercicio quedan en su expediente local. Revisa después el resultado
de los contrastes y fija un responsable y un caso que vuelva a comprobar
cada ajuste. El [plan de respuesta](../runbooks/respuesta-a-incidentes.md)
y la [guía de vulneraciones](privacidad-del-checkout.md#vulneraciones)
se aplican a hechos reales conforme a la naturaleza de la afectación.
[Reglamento de la LFPDPPP, art. 62, frs. III–IV](responsabilidad-compartida.md#textos-de-referencia).

### Cotejo de custodia del ejercicio

El 4 de diciembre de 2026 el carril documental, a cargo de la custodia del
ejercicio, volvió a investigar la procedencia del acta, la medición, el
registro de corrida, la bandeja y las tres capturas sintéticas. Las acciones
se registraron en UTC. Las siete piezas quedaron en el expediente de origen.

| Hora UTC | Actor y actuación | Origen, resultado y custodia |
| --- | --- | --- |
| 22:04:21.265–22:04:21.317 | Custodia documental. Cotejó las siete piezas con el manifiesto inicial. | El manifiesto y las piezas provienen de la corrida local. Coincidieron las siete huellas SHA-256. Los originales quedaron en la carpeta privada bajo la misma custodia. |
| 22:04:21.317–22:04:21.329 | Investigación documental. Abrió una copia de trabajo en memoria y comprobó la estructura del caso y su cronología. | Se copió la medición original. La copia coincidió con la huella del manifiesto. Quedó limitada al proceso del cotejo. |
| 22:04:21.329–22:04:21.331 | Custodia documental. Comprobó de nuevo el original antes de dar por concluido el cotejo. | La medición de origen conservó la huella `f0075cb099980501e3ceddc449518abf168b743d7814ca2d682e09a3cbfc5e03`. El expediente quedó con el custodio inicial. |
