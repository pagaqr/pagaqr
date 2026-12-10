# Responsabilidad compartida

La tienda opera la integración y conserva su evidencia. El SDK ejecuta
controles dentro de la tienda. pey, el participante bancario, el operador,
el alojamiento y el PSC acreditan los controles bajo su operación.
El guion indica que la obligación queda a cargo de otra columna.

- [Privacidad y seguridad](#privacidad-y-seguridad)
- [Consumo, contabilidad y conservación](#consumo-contabilidad-y-conservación)
- [PLD y tarjetas](#pld-y-tarjetas)
- [CoDi y evidencia de terceros](#codi-y-evidencia-de-terceros)
- [Contratación y revisión](#contratación-y-revisión)
- [Textos de referencia](#textos-de-referencia)

## Privacidad y seguridad

| Obligación | SDK | Tienda | Proveedor |
| --- | --- | --- | --- |
| [Inventario, clasificación y minimización](inventario-de-datos.md) | Esquema y logs acotados | Inventaría también sus copias, datos, encargados y plazos | Declara ubicación, servicios y acceso |
| [Aviso y licitud por finalidad](privacidad-del-checkout.md#plantilla-de-aviso-integral) | Espacio para resumen y enlace | Publica aviso y define usos y fundamento | Identifica su carácter y fines |
| [Constancia y consentimiento](privacidad-del-checkout.md#presentación-y-constancia) | Identificador de versión del aviso | Conserva versión, hora y manifestación si procede | — |
| [Acceso y rectificación](privacidad-del-checkout.md#arco-revocación-y-oposición) | Referencias y expediente | Verifica identidad, entrega datos y rectifica | Atiende instrucciones aplicables |
| [Cancelación, bloqueo y supresión](privacidad-del-checkout.md#arco-revocación-y-oposición) | Purga de datos efímeros | Aplica plazos y limita usos en todos los medios | Acredita su supresión o conservación aplicable |
| [Revocación y oposición](privacidad-del-checkout.md#arco-revocación-y-oposición) | — | Gestiona solicitudes por finalidad | Atiende instrucciones aplicables |
| [Vulneraciones y aviso al titular](privacidad-del-checkout.md#vulneraciones) | Evidencia técnica | Investiga, determina impacto y notifica | Contiene su servicio y notifica al comercio |
| [Medidas de seguridad y revisión](medidas-de-seguridad.md) | Minimización, sesión y roles | Evalúa riesgos, capacita, audita y gobierna permisos | Acredita medidas de sus sistemas |
| [Autorización de cambios y accesos a datos](medidas-de-seguridad.md) | Separa permisos de migración y runtime | Autoriza, restringe, registra y revoca | Acredita accesos privilegiados de su personal |
| [Protección de la transacción](operacion-segura.md) | Verifica pedido, firma e importe | Opera borde, cifrado, MFA, reloj, señales y salidas | Acredita seguridad a su cargo |
| [Continuidad y restauración](../runbooks/recuperar-pagos.md) | Unicidad y acuse durable | Protege copias y coteja antes de reabrir | Acredita respaldos, disponibilidad y recuperación |
| [Seguridad de código y de componentes](#contratación-y-revisión) | Protege distribución y cambios | Limita acceso a código y evalúa dependencias desplegadas | Documenta requisitos y versiones de sus componentes |

## Consumo, contabilidad y conservación

| Obligación | SDK | Tienda | Proveedor |
| --- | --- | --- | --- |
| [Oferta, precio, impuestos y cargos](consumo-pagos-y-contabilidad.md#términos-y-reclamaciones) | Lee total y versión del servidor | Informa y respeta la oferta | — |
| [Identidad, términos y entrega](consumo-pagos-y-contabilidad.md#términos-y-reclamaciones) | Confirmación y cola de entrega | Identifica contraparte, publica condiciones y ejecuta entrega | — |
| [Reclamación, reposición y bonificación](consumo-pagos-y-contabilidad.md#términos-y-reclamaciones) | Lista de incidencias | Resuelve y conserva comprobantes | Banco acredita abono e informa sus canales |
| [Devolución y segundo abono](consumo-pagos-y-contabilidad.md#términos-y-reclamaciones) | Preserva confirmación y registra incidencia | Autoriza y documenta transferencia separada | Banco ejecuta y acredita transferencia |
| [Comprobante al consumidor](consumo-pagos-y-contabilidad.md#comprobante-contabilidad-y-cfdi) | Aporta hechos del pago | Entrega comprobante | — |
| [Contabilidad y conservación fiscal](consumo-pagos-y-contabilidad.md#comprobante-contabilidad-y-cfdi) | Exporta evidencia de pago | Integra asientos, soportes y conciliación | Banco da comprobantes autorizados |
| [Emisión y entrega de CFDI](consumo-pagos-y-contabilidad.md#comprobante-contabilidad-y-cfdi) | — | Genera, vincula y conserva XML de ingreso y egreso | PAC timbra cuando corresponda |
| [Recepción y acuse de mensaje](conservacion-y-expediente.md#recepción-y-evidencia) | Distingue recepción, autenticación y resultado | Designa receptor y guarda evidencia | pey acuerda plazos, acuse y reintentos |
| [Falsa atribución](conservacion-y-expediente.md#falsa-atribución) | Verifica bytes y coteja consulta | Suspende actuación, preserva y verifica | pey acredita emisión o informa anomalía |
| [Conservación de originales](conservacion-y-expediente.md#recepción-y-evidencia) | Exporta cronología y manifiesto | Custodia originales íntegros, consultables y bloqueados según el fin | Aporta originales que custodie por acuerdo |
| [Constancia y refrendo NOM-151](conservacion-y-expediente.md#constancia-nom-151) | Aporta expediente sellable | Solicita, verifica y conserva constancia y original | PSC acreditado emite y extiende vigencia |

## PLD y tarjetas

| Obligación | SDK | Tienda | Proveedor |
| --- | --- | --- | --- |
| [Identificar clientes y actividad](alcance-pld-y-pci.md#prevención-de-lavado) | Aporta hechos del pago | Verifica identidad y actividad cuando aplique | — |
| [Identificar beneficiario controlador](alcance-pld-y-pci.md#prevención-de-lavado) | — | Recaba y verifica información según ley | — |
| [Conocer ocupación o actividad del cliente](alcance-pld-y-pci.md#prevención-de-lavado) | — | Documenta la actividad cuando aplique | — |
| [Custodiar expediente PLD](alcance-pld-y-pci.md#prevención-de-lavado) | Aporta referencias y montos | Conserva documentos y evidencia | — |
| [Presentar avisos e informes PLD](alcance-pld-y-pci.md#prevención-de-lavado) | — | Registra, prepara y presenta | — |
| [Evaluar riesgos PLD](alcance-pld-y-pci.md#prevención-de-lavado) | — | Evalúa riesgos y aplica mitigaciones | — |
| [Mantener manual PLD](alcance-pld-y-pci.md#prevención-de-lavado) | — | Aplica manual y seguimiento de personas políticamente expuestas | — |
| [Seleccionar y capacitar personal PLD](alcance-pld-y-pci.md#prevención-de-lavado) | — | Opera y acredita el programa anual | — |
| [Monitorear operaciones PLD](alcance-pld-y-pci.md#prevención-de-lavado) | Aporta hechos del pago | Acumula y monitorea operaciones | — |
| [Seguridad de página de tarjeta](alcance-pld-y-pci.md#página-de-pago-con-tarjetas) | Recorrido CoDi | Delimita alcance, evalúa y mantiene componentes | Adquirente orienta alcance de tarjeta |
| [Autorización e integridad de scripts](alcance-pld-y-pci.md#página-de-pago-con-tarjetas) | — | Inventaría, autoriza y verifica scripts | Aporta evidencia de scripts bajo su control |

## CoDi y evidencia de terceros

| Obligación | SDK | Tienda | Proveedor |
| --- | --- | --- | --- |
| [Generar el Mensaje de Cobro](consumo-pagos-y-contabilidad.md#uso-de-codi-y-conciliación-bancaria) | Solicita y muestra QR | Custodia configuración y carga original | pey y participante acreditan generador y registro |
| [Concepto y referencia numérica, regla 9.ª Bis, fr. IV, inc. c, nums. 2–3](consumo-pagos-y-contabilidad.md#uso-de-codi-y-conciliación-bancaria) | Envía concepto del intento | Coteja referencias | Participante aporta referencia numérica |
| [Mapeo de importe, regla 9.ª Bis, fr. IV, inc. c, num. 1](consumo-pagos-y-contabilidad.md#uso-de-codi-y-conciliación-bancaria) | Envía el importe exacto | Contrasta cuando recibe evidencia | pey y participante acreditan importe del mensaje |
| [Vigencia del mensaje, regla 9.ª Bis, fr. IV, inc. c, num. 4](consumo-pagos-y-contabilidad.md#uso-de-codi-y-conciliación-bancaria) | Aplica vigencia local | Distingue vigencia local y externa | pey reporta vigencia y participante aplica especificaciones |
| [Estado de vencimiento, regla 9.ª Bis, fr. IV, inc. e](consumo-pagos-y-contabilidad.md#uso-de-codi-y-conciliación-bancaria) | Registra expiración local | Contrasta estado | Banco participante acredita vencimiento efectivo |
| [Monto de solicitud bancaria, regla 9.ª Bis, fr. V, inc. c, num. 4](consumo-pagos-y-contabilidad.md#uso-de-codi-y-conciliación-bancaria) | Coteja el pago recibido | Revisa discrepancias | Banco u operador acredita lo mostrado y enviado |
| [Liquidación, reporte y CEP](consumo-pagos-y-contabilidad.md#uso-de-codi-y-conciliación-bancaria) | Concilia con evidencia de pey | Coteja con estado de cuenta y CEP | Banco y operador autorizan, liquidan y entregan datos/CEP conforme a sus atribuciones |
| [Emisión y asociación del aviso, Código de Comercio, art. 90, fr. I](conservacion-y-expediente.md#falsa-atribución) | Autentica el aviso | Preserva y contrasta | pey acredita origen y asociación |
| [Atribución de firma exigida, art. 93, párr. 2](conservacion-y-expediente.md#falsa-atribución) | — | Determina si requiere firma de partes | pey acredita mecanismo de atribución cuando corresponda |
| [Datos de creación exclusivos, art. 97, fr. I](conservacion-y-expediente.md#falsa-atribución) | Verifica con secreto compartido | Solicita evidencia si requiere firma avanzada | pey acredita material exclusivo mediante otro mecanismo |
| [Control exclusivo de esos datos, art. 97, fr. II](conservacion-y-expediente.md#falsa-atribución) | — | Solicita evidencia si aplica | pey acredita custodia exclusiva de la firma |
| [Fiabilidad de la firma, art. 90 Bis, párr. 3](conservacion-y-expediente.md#falsa-atribución) | Aplica verificación técnica | Contrasta fiabilidad antes de invocar presunción | pey aporta evidencia del método |
| [Alcance de acceso y copia, CPF, art. 211 Bis 4, párr. 2](#contratación-y-revisión) | Consulta mediante credencial | Resguarda y usa el alcance concedido | Operador acredita controles de sus credenciales reales |
| [Modificación y destrucción por privilegiados, CPF, art. 211 Bis 5, párr. 1](#contratación-y-revisión) | — | Solicita evidencia | Banco o entidad financiera aplicable acredita segregación, límites y bitácora |
| [Copia por privilegiados, CPF, art. 211 Bis 5, párr. 2](#contratación-y-revisión) | — | Solicita evidencia | Banco o entidad financiera aplicable acredita autorización y registros de copia |
| [Autenticación de clientes y API, LRITF, art. 56, párr. 1](#contratación-y-revisión) | Separa credencial y sesión | Contrata y verifica la evidencia | La ITF aplicable acredita autenticación efectiva y contrato del canal |

## Contratación y revisión

Antes de contratar pey, identifica el servicio y su operador, unión con el
participante, calidad regulatoria, información tratada, subencargados y
ubicaciones. Revisa disponibilidad, continuidad, límites, seguridad de
aplicación y acceso a código y sistemas. Confirma el alcance de la
credencial y la segregación de accesos humanos y de servicio, incluido el
registro de acciones de operadores. Para obligaciones de sistemas financieros
confirma a qué institución y sistema corresponden antes de atribuirlas a
pey. Documenta qué requisitos comunicas a proveedores de componentes.

Pacta firma y versión del aviso, esquema y URL de recepción, acuse y
reintentos, rotación y revocación, consultas autenticadas, conciliación,
contactos y tiempos de aviso de incidentes. Define instrucciones, devolución
o supresión al terminar, revisión de cambios y evidencia de salida. Para
hosting, PAC y PSC documenta sus requisitos y medios de verificación en el
mismo inventario de proveedores. Revisa contratos, credenciales, alcance e
incidentes al menos al renovar y al cambiar datos, operadores o servicio.
[CPF, art. 211 Bis 4, párrs. 1–2, y 211 Bis 5, párrs. 1–2. LFPC,
art. 76 Bis 1, fr. V. LFPDPPP, art. 58, fr. XIX, y Reglamento, art. 60,
párr. 2, fr. IV](#textos-de-referencia).

## Textos de referencia

Las fechas identifican las versiones de esta guía. La tienda coteja su
aplicabilidad y vigencia antes de publicar su aviso y operar sus controles.

- [LFPDPPP](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf), DOF
  2025-03-20, última reforma 2025-11-14.
  [Reglamento](https://www.diputados.gob.mx/LeyesBiblio/regley/Reg_LFPDPPP.pdf),
  DOF 2011-12-21, en lo compatible con la ley de 2025.
- [LFPC](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPC.pdf), DOF
  1992-12-24, última reforma 2025-12-12.
- [Código de Comercio](https://www.diputados.gob.mx/LeyesBiblio/pdf/CCom.pdf),
  DOF 1889-10-07 a 1889-12-13, última reforma 2025-11-14.
- [CFF](https://www.diputados.gob.mx/LeyesBiblio/pdf/CFF.pdf), DOF
  1981-12-31, última reforma 2026-04-09.
- [LFPIORPI](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPIORPI.pdf),
  DOF 2012-10-17, última reforma 2025-07-16.
- [CPF](https://www.diputados.gob.mx/LeyesBiblio/pdf/CPF.pdf), texto
  con última reforma DOF 2026-11-13.
- [Circular 13/2017](https://www.banxico.org.mx/marco-normativo/normativa-emitida-por-el-banco-de-mexico/circular-13-2017/sistemas-pago-disposiciones-b.html),
  DOF 2017-07-04, compilada hasta 1/2025, DOF 2025-02-21.
  [Circular 14/2017](https://www.banxico.org.mx/marco-normativo/normativa-emitida-por-el-banco-de-mexico/circular-14-2017/sistema-pagos-spei-disposicio.html),
  DOF 2017-07-04, compilada hasta 9/2026, DOF 2026-06-17.
- [LRITF](https://www.diputados.gob.mx/LeyesBiblio/pdf/LRITF.pdf), DOF
  2018-03-09. [LIC](https://www.diputados.gob.mx/LeyesBiblio/pdf/LIC.pdf),
  DOF 1990-07-18. [LSP](https://www.diputados.gob.mx/LeyesBiblio/pdf/LSP.pdf),
  DOF 2002-12-12. Última reforma de las tres, DOF 2025-11-14.
- [NOM-151-SCFI-2016](https://dof.gob.mx/normasOficiales/6499/seeco11_C/seeco11_C.html),
  DOF 2017-03-30, en vigor desde 2017-09-26.

## Registro de obligaciones y controles

Antes de activar un tratamiento, un proveedor o un cambio de entorno,
la tienda registra fuente y versión, obligación, alcance, responsable,
control, comprobación y fecha de revisión. Conserva la comprobación ligada
al despliegue evaluado. Si la evidencia de un control obligatorio falta,
la persona responsable decide qué operación restringir y quién obtiene la
evidencia antes de habilitarla. Revisa el registro al cambiar el aviso, el
plan, el acuerdo o los servicios que reciben datos.

| Obligación en la integración de referencia | Control y comprobación |
| --- | --- |
| Poner a disposición el aviso antes de tratar el celular. LFPDPPP, arts. 14–16, fr. II del art. 16. | La tienda registra la versión y el canal. La prueba de página coteja la constancia y el enlace antes del campo de celular (`apps/demo/test/integration/order-page.test.ts:82`). |
| Proteger bases y evidencia de pago. LFPDPPP, arts. 18 y 58, fr. XI. | Operación separa la identidad de migración de la aplicación. La prueba de base coteja que la aplicación puede insertar en la cronología, pero no modificar su historial (`packages/postgres/test/integration/migrations.test.ts`). |
| Acotar datos, permisos y avisos frente a cada encargado. | La tienda coteja la versión acordada, el alcance de permisos y el canal de incidentes con la [ficha de proveedores](proveedores-de-la-demo.md). Registra las cláusulas efectivamente aceptadas y el resultado del cotejo del servicio. |
