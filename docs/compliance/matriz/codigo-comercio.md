# Código de Comercio DOF 1889-10-07 a 1889-12-13, última reforma 2025-11-14

> Registro de requisitos para Código de Comercio.
>
> **Última actualización** · 2026-12-04 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · Código de Comercio, DOF 1889-10-07 a 1889-12-13, última reforma 2025-11-14.
- **Fuente** · ccom.pdf.
- **SHA-256** · `b99bbf981434011b6351ef308922fea90f6f0f8777b113183cf1737840c5bbef`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Habilita | 18 |
| Habilita en parte | 8 |
| No verificable | 22 |
| No aplica | 10 |

Total de requisitos: 58.

## Hallazgos

| Requisito | Resultado |
| --- | --- |
| CCOM:art.33.inc.c | Habilita en parte |
| CCOM:art.38 | Habilita en parte |
| CCOM:art.46-bis | Habilita en parte |
| CCOM:art.49.p.1 | Habilita en parte |
| CCOM:art.49.p.2 | Habilita en parte |
| CCOM:art.93.p.1 | Habilita en parte |
| CCOM:art.95-bis-2 | Habilita en parte |
| CCOM:art.97.fr.IV | Habilita en parte |

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| CCOM:art.33.inc.a | Identificar operación y documento comprobatorio | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:236` «shows one payment and delivery in the buyer timeline»; `packages/postgres/test/integration/payment-notice.test.ts:260` «exports the original receipt before settlement and preserves it through redelivery»; `docs/compliance/consumo-pagos-y-contabilidad.md:66`; `packages/postgres/src/order-evidence.ts:52` |
| CCOM:art.33.inc.b | Seguir operaciones hasta las acumulaciones contables | Indirecto (tienda) | Habilita | `packages/postgres/README.md:102`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/consumo-pagos-y-contabilidad.md:66`; `packages/postgres/src/order-evidence.ts:52`; `apps/demo/src/store/postgres-orders.ts:43`; `docs/compliance/consumo-pagos-y-contabilidad.md:86` |
| CCOM:art.33.inc.c | Preparar estados financieros desde la contabilidad | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:274`; `docs/compliance/consumo-pagos-y-contabilidad.md:66` |
| CCOM:art.33.inc.d | Relacionar estados financieros con cuentas y operaciones | Indirecto (tienda) | Habilita | `docs/architecture.md:274`; `docs/compliance/consumo-pagos-y-contabilidad.md:66`; `packages/postgres/src/order-evidence.ts:52`; `apps/demo/src/store/postgres-orders.ts:43`; `docs/compliance/consumo-pagos-y-contabilidad.md:86` |
| CCOM:art.33.inc.e | Controles internos contra omisiones e incorrecciones | Indirecto (tienda) | Habilita | `packages/postgres/test/integration/timeline.test.ts:45` «rolls confirmation and its notice back when the timeline is unavailable»; `packages/postgres/README.md:102`; `docs/architecture.md:229`; `docs/compliance/consumo-pagos-y-contabilidad.md:66`; `packages/postgres/src/order-evidence.ts:52`; `apps/demo/src/store/postgres-orders.ts:43`; `docs/compliance/consumo-pagos-y-contabilidad.md:86` |
| CCOM:art.38 | Archivo de comprobantes originales y plazo mercantil | Indirecto (tienda) | Habilita en parte | `apps/demo/test/postgres/payment-routes.test.ts:160` «hands the notice to the SDK with its exact bytes»; `packages/postgres/README.md:102`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45` |
| CCOM:art.46-bis | Conservación o digitalización conforme a la NOM | Indirecto (tienda) | Habilita en parte | `packages/postgres/README.md:102`; `docs/architecture.md:274`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45` |
| CCOM:art.49.p.1 | Conservar al menos diez años originales con contratos o compromisos | Indirecto (tienda) | Habilita en parte | `packages/postgres/README.md:102`; `docs/runbooks/cobro-real-demo.md:33` |
| CCOM:art.49.p.2 | Original de mensaje íntegro, inalterado, accesible y método aplicable | Indirecto (tienda) | Habilita en parte | `packages/postgres/test/integration/migrations.test.ts:128` «keeps the order timeline insert-only for the application role»; `apps/demo/test/postgres/payment-routes.test.ts:160` «hands the notice to the SDK with its exact bytes»; `packages/postgres/README.md:102`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45` |
| CCOM:art.89-bis | Efectos jurídicos y admisión de evidencia electrónica | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:160` «hands the notice to the SDK with its exact bytes»; `packages/postgres/README.md:102`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/migrations/009_notice_receipts.sql:2`; `packages/pagaqr/src/adapters/fetch/index.ts:24`; `docs/compliance/conservacion-y-expediente.md:103` |
| CCOM:art.89.def.destinatario | Destinatario designado y diferencia con intermediario | Indirecto (tienda) | Habilita | `packages/pagaqr/src/adapters/fetch/index.ts:22`; `docs/architecture.md:164`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/migrations/009_notice_receipts.sql:2`; `packages/pagaqr/src/adapters/fetch/index.ts:24`; `docs/compliance/conservacion-y-expediente.md:103` |
| CCOM:art.89.def.emisor | Emisor del aviso en nombre propio o por cuya cuenta se envía | Indirecto (proveedor) | No verificable | `docs/architecture.md:164`; `SECURITY.md:35` |
| CCOM:art.89.def.intermediario | Intermediario que actúa por cuenta de otra persona respecto del mensaje | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| CCOM:art.89.def.mensaje | Identificar mensaje, emisor, destinatario y sistema | Indirecto (tienda) | Habilita | `packages/pagaqr/src/adapters/fetch/index.ts:22`; `docs/architecture.md:164`; `SECURITY.md:35`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/migrations/009_notice_receipts.sql:2`; `packages/pagaqr/src/adapters/fetch/index.ts:24`; `docs/compliance/conservacion-y-expediente.md:103` |
| CCOM:art.89.def.sistema-informacion | Sistema que genera, envía, recibe, archiva o procesa el mensaje | Indirecto (tienda) | Habilita | `packages/pagaqr/src/app/notice-handler.ts:95`; `packages/postgres/migrations/001_initial.sql:22`; `docs/architecture.md:164`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/migrations/009_notice_receipts.sql:2`; `packages/pagaqr/src/adapters/fetch/index.ts:24`; `docs/compliance/conservacion-y-expediente.md:103` |
| CCOM:art.90-bis.p.1.fr.I | Aplicar el procedimiento de verificación convenido | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:160` «hands the notice to the SDK with its exact bytes»; `docs/architecture.md:164`; `docs/runbooks/contrato-pey-real.md:3`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/migrations/009_notice_receipts.sql:2`; `packages/pagaqr/src/adapters/fetch/index.ts:24`; `docs/compliance/conservacion-y-expediente.md:103` |
| CCOM:art.90-bis.p.1.fr.II | Mensaje procedente del acto de un intermediario habilitado | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/architecture.md:164` |
| CCOM:art.90-bis.p.2.fr.I | Reacción tras aviso de que el mensaje no vino del emisor | Indirecto (tienda) | Habilita | `docs/runbooks/campana-captura-pey.md:138`; `docs/architecture.md:191`; `docs/runbooks/cobro-real-demo.md:60`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/migrations/009_notice_receipts.sql:2`; `packages/pagaqr/src/adapters/fetch/index.ts:24`; `docs/compliance/conservacion-y-expediente.md:103` |
| CCOM:art.90-bis.p.2.fr.II | No actuar cuando se conoce o debe conocer que el mensaje no es del emisor | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:160` «hands the notice to the SDK with its exact bytes»; `docs/architecture.md:164`; `docs/architecture.md:191`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/migrations/009_notice_receipts.sql:2`; `packages/pagaqr/src/adapters/fetch/index.ts:24`; `docs/compliance/conservacion-y-expediente.md:103` |
| CCOM:art.90-bis.p.3 | Diligencia en verificación de fiabilidad de firma electrónica | Indirecto (tienda) | No verificable | `packages/pagaqr/src/adapters/fetch/index.ts:22`; `apps/demo/test/postgres/payment-routes.test.ts:160` «hands the notice to the SDK with its exact bytes»; `docs/architecture.md:164`; `docs/residuos-de-auditoria.md:133`; `docs/compliance/responsabilidad-compartida.md:64` |
| CCOM:art.90-bis.p.4 | Comunicaciones electrónicas certificadas cuando se pacten | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CCOM:art.90.fr.I | Procedencia de un mensaje del propio emisor | Indirecto (tienda) | No verificable | `apps/demo/test/postgres/payment-routes.test.ts:160` «hands the notice to the SDK with its exact bytes»; `docs/architecture.md:164`; `docs/residuos-de-auditoria.md:129`; `docs/compliance/responsabilidad-compartida.md:64` |
| CCOM:art.90.fr.II | Atribución por medio de identificación del emisor | Indirecto (tienda) | Habilita | `packages/pagaqr/src/adapters/fetch/index.ts:22`; `apps/demo/test/postgres/payment-routes.test.ts:160` «hands the notice to the SDK with its exact bytes»; `docs/architecture.md:164`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/migrations/009_notice_receipts.sql:2`; `packages/pagaqr/src/adapters/fetch/index.ts:24`; `docs/compliance/conservacion-y-expediente.md:103` |
| CCOM:art.90.fr.III | Envío por sistema programado por el emisor | Indirecto (tienda) | No verificable | `docs/architecture.md:164`; `SECURITY.md:35` |
| CCOM:art.91-bis | Expedición al salir del control del emisor | Indirecto (tienda) | No verificable | `packages/pagaqr/src/adapters/fetch/index.ts:22`; `docs/architecture.md:164` |
| CCOM:art.91.fr.I | Recepción en el sistema designado | Indirecto (tienda) | Habilita | `packages/postgres/test/integration/payment-notice.test.ts:260` «exports the original receipt before settlement and preserves it through redelivery»; `packages/pagaqr/src/adapters/fetch/notice-route.ts:27`; `packages/pagaqr/src/app/notice-handler.ts:122`; `docs/compliance/conservacion-y-expediente.md:11` |
| CCOM:art.91.fr.II | Recepción tras recuperar de un sistema no designado | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CCOM:art.91.fr.III | Recepción sin sistema previamente designado | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CCOM:art.92.fr.I.inc.a | Acuse por comunicación automatizada | Indirecto (tienda) | Habilita | `packages/postgres/test/integration/payment-notice.test.ts:260` «exports the original receipt before settlement and preserves it through redelivery»; `docs/compliance/conservacion-y-expediente.md:25`; `packages/pagaqr/src/adapters/fetch/notice-route.ts:67` |
| CCOM:art.92.fr.I.inc.b | Acuse por un acto que demuestre recepción | Indirecto (tienda) | No verificable | `packages/postgres/migrations/001_initial.sql:22`; `docs/architecture.md:164`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `packages/postgres/test/integration/payment-notice.test.ts:260` «exports the original receipt before settlement and preserves it through redelivery»; `packages/postgres/src/order-evidence.ts:52`; `docs/residuos-de-auditoria.md:197` |
| CCOM:art.92.fr.II | Efectos sujetos al acuse en plazo | Indirecto (tienda) | No verificable | `docs/architecture.md:164`; `SECURITY.md:35` |
| CCOM:art.92.fr.III.inc.a | Supuesto de acuse solicitado sin condicionar expresamente los efectos | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/architecture.md:164` |
| CCOM:art.92.fr.III.inc.b | Acuse fuera de plazo y aviso con nuevo plazo | Indirecto (tienda) | No verificable | `docs/architecture.md:164`; `docs/runbooks/contrato-pey-real.md:3`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `packages/postgres/test/integration/payment-notice.test.ts:260` «exports the original receipt before settlement and preserves it through redelivery»; `packages/postgres/src/order-evidence.ts:52`; `docs/residuos-de-auditoria.md:198` |
| CCOM:art.92.fr.IV | Presunción sobre requisitos técnicos expresados en el acuse | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:160` «hands the notice to the SDK with its exact bytes»; `docs/architecture.md:164`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/migrations/009_notice_receipts.sql:2`; `docs/compliance/conservacion-y-expediente.md:103` |
| CCOM:art.92.fr.V | Comunicaciones electrónicas certificadas pactadas | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CCOM:art.93-bis.fr.I | Garantía confiable de integridad desde la forma definitiva | Indirecto (tienda) | No verificable | `apps/demo/src/pagaqr/compose.ts:83`; `apps/demo/src/pagaqr/compose.ts:51`; `apps/demo/src/pagaqr/compose.ts:41`; `packages/postgres/test/integration/migrations.test.ts:128` «keeps the order timeline insert-only for the application role»; `packages/postgres/README.md:102`; `docs/architecture.md:274`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `packages/postgres/test/integration/payment-notice.test.ts:260` «exports the original receipt before settlement and preserves it through redelivery»; `packages/postgres/src/order-evidence.ts:52`; `docs/residuos-de-auditoria.md:199` |
| CCOM:art.93-bis.fr.II | Posibilidad de mostrar la información cuya presentación se requiere | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:267` «hides the timeline from another buyer just like an unknown order»; `packages/postgres/README.md:102`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/test/integration/fetch-routes.test.ts:178` «keeps unauthorized orders indistinguishable from missing orders»; `docs/compliance/conservacion-y-expediente.md:103` |
| CCOM:art.93.p.1 | Forma escrita mediante información íntegra y accesible | Indirecto (tienda) | Habilita en parte | `packages/postgres/README.md:102`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45` |
| CCOM:art.93.p.2 | Atribución de firma exigida | Indirecto (tienda) | No verificable | `apps/demo/test/postgres/payment-routes.test.ts:160` «hands the notice to the SDK with its exact bytes»; `packages/pagaqr/src/adapters/fetch/index.ts:22`; `docs/architecture.md:164`; `docs/residuos-de-auditoria.md:130`; `docs/compliance/responsabilidad-compartida.md:64` |
| CCOM:art.94.fr.I | Establecimiento relevante de parte con varios establecimientos | Indirecto (tienda) | No verificable | `SECURITY.md:35` |
| CCOM:art.94.fr.II | Residencia habitual cuando no existe establecimiento | Indirecto (tienda) | No verificable | `SECURITY.md:35` |
| CCOM:art.95-bis-1.inc.a | Formato de digitalización elegido por comerciante | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CCOM:art.95-bis-1.inc.b | Firma avanzada del documento digitalizado y anexos | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CCOM:art.95-bis-1.inc.c | Presunción en digitalización a cargo de PSC | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CCOM:art.95-bis-1.inc.d | Protección de datos de documentos en poder del PSC | Indirecto (proveedor) | No verificable | `packages/postgres/README.md:102`; `docs/runbooks/aviso-privacidad-captura-pey.md:10` |
| CCOM:art.95-bis-1.inc.e | Confidencialidad del PSC que digitaliza | Indirecto (proveedor) | No verificable | `packages/postgres/README.md:102` |
| CCOM:art.95-bis-2 | Control del comerciante sobre mensajes conservados | Indirecto (tienda) | Habilita en parte | `packages/postgres/src/roles.ts:21`; `packages/postgres/README.md:102`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45` |
| CCOM:art.95-bis-3 | Acreditación del PSC que digitaliza o almacena | Indirecto (proveedor) | No verificable | `packages/postgres/README.md:102` |
| CCOM:art.95-bis-4 | Presunción de supervisión en digitalización por PSC | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CCOM:art.95-bis-5 | Presunción por almacenamiento en PSC conforme a NOM | Indirecto (proveedor) | No verificable | `packages/postgres/README.md:102` |
| CCOM:art.95-bis-6.fr.I | Acreditación y revocación de prestadores por la Secretaría | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CCOM:art.95-bis-6.fr.II | Verificación de operaciones del PSC por la Secretaría | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CCOM:art.95.p.1 | Tratar el mensaje como el que quiso enviar el emisor, con diligencia | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:160` «hands the notice to the SDK with its exact bytes»; `docs/architecture.md:164`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/migrations/009_notice_receipts.sql:2`; `packages/pagaqr/src/adapters/fetch/index.ts:24`; `docs/compliance/conservacion-y-expediente.md:103` |
| CCOM:art.95.p.2 | Reconocer reenvíos como duplicados | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:236` «shows one payment and delivery in the buyer timeline»; `packages/postgres/migrations/001_initial.sql:22`; `docs/architecture.md:164`; `docs/runbooks/cobro-real-demo.md:33` |
| CCOM:art.97.fr.I | Datos de creación correspondientes exclusivamente al firmante | Indirecto (tienda) | No verificable | `packages/pagaqr/src/adapters/fetch/index.ts:22`; `docs/architecture.md:164`; `docs/residuos-de-auditoria.md:131`; `docs/compliance/responsabilidad-compartida.md:64` |
| CCOM:art.97.fr.II | Control exclusivo del firmante sobre datos de creación | Indirecto (tienda) | No verificable | `packages/pagaqr/src/adapters/fetch/index.ts:22`; `docs/architecture.md:164`; `docs/residuos-de-auditoria.md:132`; `docs/compliance/responsabilidad-compartida.md:64` |
| CCOM:art.97.fr.III | Detección de alteraciones de la firma | Indirecto (tienda) | No verificable | `apps/demo/test/postgres/payment-routes.test.ts:160` «hands the notice to the SDK with its exact bytes»; `docs/architecture.md:164`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `docs/residuos-de-auditoria.md:200` |
| CCOM:art.97.fr.IV | Detección de alteraciones en la información firmada | Indirecto (tienda) | Habilita en parte | `apps/demo/test/postgres/payment-routes.test.ts:160` «hands the notice to the SDK with its exact bytes»; `packages/postgres/README.md:102`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45` |
