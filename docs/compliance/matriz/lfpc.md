# Ley Federal de Protección al Consumidor DOF 1992-12-24, última reforma 2025-12-12

> Registro de requisitos para Ley Federal de Protección al Consumidor.
>
> **Última actualización** · 2026-12-04 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · Ley Federal de Protección al Consumidor, DOF 1992-12-24, última reforma 2025-12-12.
- **Fuente** · lfpc.pdf.
- **SHA-256** · `7fea623841fd6e05e8c0d01d2cf09f85b0b8e58ba4d9e4f6711f8bad1f448e55`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Habilita | 21 |
| Habilita en parte | 5 |
| No verificable | 1 |
| No aplica | 9 |

Total de requisitos: 36.

## Hallazgos

| Requisito | Resultado |
| --- | --- |
| LFPC:art.76-bis.fr.III | Habilita en parte |
| LFPC:art.92-ter.p.3 | Habilita en parte |
| LFPC:art.92.fr.I | Habilita en parte |
| LFPC:art.92.fr.II | Habilita en parte |
| LFPC:art.92.fr.IV | Habilita en parte |

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| LFPC:art.1.fr.VIII | Protección efectiva y uso adecuado de datos en transacciones electrónicas | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:282` «hides the timeline from another buyer just like an unknown order»; `apps/demo/e2e/payment.spec.ts:314` «shows no sentinel value on success or error»; `docs/architecture.md:215`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `docs/compliance/controles-de-la-demo.md:23`; `docs/compliance/privacidad-del-checkout.md:67`; `apps/demo/test/integration/order-page.test.ts:80` «makes the recorded privacy notice available before choosing a payment channel»; `packages/pagaqr/test/unit/logger.test.ts:75` «never writes a trap value» |
| LFPC:art.7-bis.p.1 | Monto total notorio antes de pagar | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:409`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `apps/demo/test/integration/order-page.test.ts:58` «shows the lines and the total with the checkout in its slot»; `apps/demo/test/integration/order-page.test.ts:104` «passes the checkout the order as the server read it» |
| LFPC:art.7-bis.p.2 | Incluir impuestos, comisiones y cargos en el total | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:405`; `docs/architecture.md:71`; `docs/architecture.md:151`; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `packages/pagaqr/test/integration/pey-charges.test.ts:18` «creates a QR charge with the exact amount literal»; `apps/demo/src/store/postgres-orders.ts:43` |
| LFPC:art.7.p.1 | Información y respeto de condiciones ofrecidas | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:405`; `docs/architecture.md:71`; `docs/runbooks/cobro-real-demo.md:23`; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `packages/pagaqr/test/integration/pey-charges.test.ts:18` «creates a QR charge with the exact amount literal»; `apps/demo/src/store/postgres-orders.ts:43` |
| LFPC:art.10.p.1 | Protección de libertad e integridad ante registros o presunta flagrancia y consecuencias del registro indebido | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPC:art.10.p.2 | Sin métodos coercitivos, servicios añadidos o cargos sin base | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:152`; `apps/demo/test/postgres/payment-routes.test.ts:251` «shows one payment and delivery in the buyer timeline»; `docs/architecture.md:151`; `docs/runbooks/cobro-real-demo.md:23`; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `packages/pagaqr/test/integration/pey-charges.test.ts:18` «creates a QR charge with the exact amount literal»; `packages/postgres/test/integration/payment-notice.test.ts:205` «keeps a second payment of the same order as an incident» |
| LFPC:art.12 | Entregar factura, recibo o comprobante específico | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:251` «shows one payment and delivery in the buyer timeline»; `docs/architecture.md:274`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/consumo-pagos-y-contabilidad.md:66`; `packages/postgres/src/order-evidence.ts:52`; `apps/demo/src/store/postgres-orders.ts:43`; `docs/compliance/consumo-pagos-y-contabilidad.md:86` |
| LFPC:art.16.p.1 | Acceso gratuito a datos usados con fines publicitarios | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPC:art.17.p.1 | Identificar al proveedor y al emisor de publicidad al consumidor | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPC:art.17.p.2 | Oposición a contactos comerciales y cesión mercadotécnica | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPC:art.18 | Registro público de oposición publicitaria | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPC:art.18-bis | No usar datos publicitarios para otras finalidades ni contactar a quien se opone y corresponsabilidad por mercadotecnia encargada | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPC:art.32.p.1 | Información comercial veraz, comprobable y clara | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:405`; `README.md:12`; `docs/runbooks/cobro-real-demo.md:23`; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `apps/demo/test/postgres/payment-routes.test.ts:553` «uses the displayed catalog quantities and prices for the exact payment amount»; `apps/demo/test/integration/order-page.test.ts:168` «shows the demonstration terms and order support before requesting payment»; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `apps/demo/README.md:141` |
| LFPC:art.76-bis-1.fr.I | Especificaciones, características y términos de la oferta | Indirecto (tienda) | Habilita | `apps/demo/README.md:35`; `docs/runbooks/cobro-real-demo.md:23`; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `apps/demo/test/postgres/payment-routes.test.ts:553` «uses the displayed catalog quantities and prices for the exact payment amount»; `apps/demo/test/integration/order-page.test.ts:168` «shows the demonstration terms and order support before requesting payment»; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `apps/demo/README.md:141` |
| LFPC:art.76-bis-1.fr.II | Comprobar que el pedido refleja la intención de compra | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:403`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `apps/demo/test/integration/order-page.test.ts:58` «shows the lines and the total with the checkout in its slot»; `apps/demo/test/integration/order-page.test.ts:104` «passes the checkout the order as the server read it» |
| LFPC:art.76-bis-1.fr.III | Aceptación de la operación por el consumidor | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:152`; `apps/demo/test/postgres/order-acceptance.test.ts:9` «records only the exact accepted quote and retains it when the order changes»; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `apps/demo/README.md:141`; `apps/demo/src/store/order-input.ts:26`; `apps/demo/src/store/order-service.ts:36`; `apps/demo/src/store/order-routes.ts:21`; `apps/demo/test/postgres/payment-routes.test.ts:729` «refuses a charge without acceptance of the current offer»; `apps/demo/test/postgres/payment-routes.test.ts:300` «traces an order edit before another payment is requested»; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `apps/demo/README.md:146` |
| LFPC:art.76-bis-1.fr.IV | Soporte de prueba de la transacción | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:251` «shows one payment and delivery in the buyer timeline»; `packages/postgres/README.md:102`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/conservacion-y-expediente.md:3`; `docs/compliance/conservacion-y-expediente.md:45`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/migrations/009_notice_receipts.sql:2`; `packages/pagaqr/src/adapters/fetch/index.ts:24`; `docs/compliance/conservacion-y-expediente.md:103` |
| LFPC:art.76-bis-1.fr.V | Seguridad de información personal y transacción | Indirecto (tienda) | Habilita | `apps/demo/e2e/payment.spec.ts:314` «shows no sentinel value on success or error»; `apps/demo/test/postgres/payment-routes.test.ts:282` «hides the timeline from another buyer just like an unknown order»; `docs/architecture.md:164`; `docs/compliance/responsabilidad-compartida.md:1`; `docs/compliance/responsabilidad-compartida.md:85`; `packages/pagaqr/test/integration/startup.test.ts:369` «refuses a gateway URL different from the validated configuration»; `packages/postgres/src/roles.ts:14` |
| LFPC:art.76-bis-1.fr.VI | Mecanismos de peticiones, quejas o reclamos | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:405`; `SECURITY.md:35`; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `apps/demo/test/postgres/order-support.test.ts:9` «delivers one support case to the operator for the buyer of the order»; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `apps/demo/README.md:210` |
| LFPC:art.76-bis-1.fr.VII | Mecanismos de identidad, pago y entrega | Indirecto (tienda) | Habilita | `apps/demo/src/pagaqr/access.ts:10`; `apps/demo/test/postgres/payment-routes.test.ts:251` «shows one payment and delivery in the buyer timeline»; `docs/architecture.md:205`; `docs/runbooks/cobro-real-demo.md:23`; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `packages/postgres/test/integration/fetch-routes.test.ts:178` «keeps unauthorized orders indistinguishable from missing orders»; `packages/pagaqr/src/ports/inbound.ts:75` |
| LFPC:art.76-bis.fr.I | Confidencialidad y límites de comunicación a terceros | Indirecto (tienda) | Habilita | `apps/demo/e2e/payment.spec.ts:314` «shows no sentinel value on success or error»; `apps/demo/test/postgres/payment-routes.test.ts:282` «hides the timeline from another buyer just like an unknown order»; `docs/architecture.md:215`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `packages/checkout-react/src/checkout.tsx:138`; `apps/demo/test/postgres/order-repository.test.ts:93` «keeps the first availability of each privacy notice version by order» |
| LFPC:art.76-bis.fr.II | Usar seguridad técnica e informar previamente su alcance general | Indirecto (tienda) | Habilita | `apps/demo/src/proxy.ts:18`; `apps/demo/e2e/payment.spec.ts:172` «enforces the production nonce before storefront scripts run»; `docs/architecture.md:164`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `packages/checkout-react/src/checkout.tsx:138`; `apps/demo/test/postgres/order-repository.test.ts:93` «keeps the first availability of each privacy notice version by order» |
| LFPC:art.76-bis.fr.III | Domicilio, teléfonos y medios de reclamación antes de contratar | Indirecto (tienda) | Habilita en parte | `packages/checkout-react/src/checkout.tsx:405`; `apps/demo/README.md:35`; `docs/compliance/consumo-pagos-y-contabilidad.md:3` |
| LFPC:art.76-bis.fr.IV | Evitar engaño sobre el producto o servicio | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:405`; `docs/architecture.md:71`; `docs/runbooks/cobro-real-demo.md:23`; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `apps/demo/test/postgres/payment-routes.test.ts:553` «uses the displayed catalog quantities and prices for the exact payment amount»; `apps/demo/test/integration/order-page.test.ts:168` «shows the demonstration terms and order support before requesting payment»; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `apps/demo/README.md:141` |
| LFPC:art.76-bis.fr.IX | Cancelación inmediata de suscripciones o membresías | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPC:art.76-bis.fr.V | Informar términos, condiciones, costos, cargos y formas de pago | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:405`; `docs/architecture.md:151`; `docs/runbooks/cobro-real-demo.md:23`; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `packages/pagaqr/test/integration/pey-charges.test.ts:18` «creates a QR charge with the exact amount literal»; `apps/demo/src/store/postgres-orders.ts:43` |
| LFPC:art.76-bis.fr.VI | Respetar cantidad, calidad y decisión sobre avisos comerciales | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:405`; `docs/architecture.md:151`; `docs/runbooks/cobro-real-demo.md:23`; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `apps/demo/test/postgres/payment-routes.test.ts:553` «uses the displayed catalog quantities and prices for the exact payment amount»; `apps/demo/test/integration/order-page.test.ts:168` «shows the demonstration terms and order support before requesting payment»; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `apps/demo/README.md:141` |
| LFPC:art.76-bis.fr.VII | Protección frente a prácticas poco claras dirigidas a población vulnerable | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:405`; `docs/runbooks/cobro-real-demo.md:23`; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `apps/demo/test/postgres/payment-routes.test.ts:553` «uses the displayed catalog quantities and prices for the exact payment amount»; `apps/demo/test/integration/order-page.test.ts:168` «shows the demonstration terms and order support before requesting payment»; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `apps/demo/README.md:141` |
| LFPC:art.76-bis.fr.VIII | Información y consentimiento en cargos recurrentes | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPC:art.92-ter.p.1 | Bonificación mínima cuando se configura el supuesto | Indirecto (tienda) | Habilita | `docs/runbooks/cobro-real-demo.md:60`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `packages/postgres/src/order-evidence.ts:52`; `packages/pagaqr/test/integration/pey-charges.test.ts:18` «creates a QR charge with the exact amount literal» |
| LFPC:art.92-ter.p.3 | Comprobante para hacer efectiva una bonificación | Indirecto (tienda) | Habilita en parte | `docs/runbooks/cobro-real-demo.md:33`; `docs/architecture.md:274`; `docs/compliance/consumo-pagos-y-contabilidad.md:66` |
| LFPC:art.92.fr.I | Devolución o reposición cuando falta contenido o cantidad | Indirecto (tienda) | Habilita en parte | `packages/postgres/README.md:95`; `docs/runbooks/cobro-real-demo.md:60`; `docs/compliance/consumo-pagos-y-contabilidad.md:3` |
| LFPC:art.92.fr.II | Devolución o reposición por producto no conforme | Indirecto (tienda) | Habilita en parte | `packages/postgres/README.md:95`; `docs/runbooks/cobro-real-demo.md:60`; `docs/compliance/consumo-pagos-y-contabilidad.md:3` |
| LFPC:art.92.fr.III | Reposición o devolución por reparación insatisfactoria | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPC:art.92.fr.IV | Otros supuestos legales de reposición o devolución | Indirecto (tienda) | Habilita en parte | `packages/postgres/README.md:95`; `docs/runbooks/cobro-real-demo.md:60`; `docs/compliance/consumo-pagos-y-contabilidad.md:3` |
| LFPC:art.92.p.forma-de-pago | Devolver por la misma forma de pago salvo aceptación de otra | Indirecto (tienda) | No verificable | `packages/postgres/README.md:95`; `docs/runbooks/cobro-real-demo.md:60`; `docs/compliance/consumo-pagos-y-contabilidad.md:3`; `docs/residuos-de-auditoria.md:182` |
