# OWASP Web Security Testing Guide, Business Logic Testing v4.2 (BUSL-01 a 09) y latest (BUSL-10); checklist en wstg commit 9cf6efc6af4013ab2a82816c5a5582bae2f003c8

> Registro de requisitos para OWASP Web Security Testing Guide, Business Logic Testing.
>
> **Última actualización** · 2026-12-06 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · OWASP Web Security Testing Guide, Business Logic Testing, v4.2 (BUSL-01 a 09) y latest (BUSL-10); checklist en wstg commit 9cf6efc6af4013ab2a82816c5a5582bae2f003c8.
- **Fuente** · <https://raw.githubusercontent.com/OWASP/wstg/9cf6efc6af4013ab2a82816c5a5582bae2f003c8/checklists/checklist.json>.
- **SHA-256** · `b86e3e98ce2646d051105be7cbe00d79b14048b3268b1e4ef7bc6697c2250f84`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Cumple | 8 |
| No aplica | 2 |

Total de requisitos: 10.

## Hallazgos

Sin hallazgos abiertos.

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| WSTG-BUSL-01 | Business Logic Data Validation | Aplica | Cumple | `packages/pagaqr/src/adapters/fetch/routes.ts:46`; `packages/postgres/test/integration/fetch-routes.test.ts:149` «rejects the amount and unknown fields before the gateway»; `packages/postgres/test/integration/fetch-routes.test.ts:937` «requires a positive safe integer version»; `apps/demo/test/integration/orders.test.ts:66` «rejects unknown and repeated products, bad quantities and empty orders» |
| WSTG-BUSL-02 | Ability to Forge Requests | Aplica | Cumple | `packages/postgres/test/integration/fetch-routes.test.ts:928` «refuses a charge for a version the buyer did not see before the gateway»; `packages/postgres/test/integration/fetch-routes.test.ts:128` «rejects a charge without the store origin»; `packages/postgres/test/integration/fetch-routes.test.ts:178` «keeps unauthorized orders indistinguishable from missing orders»; `apps/demo/test/unit/orders.test.ts:35` «ignores any price sent by the browser» |
| WSTG-BUSL-03 | Integrity Checks | Aplica | Cumple | `packages/postgres/test/integration/migrations.test.ts:128` «keeps the order timeline insert-only for the application role»; `packages/postgres/test/integration/persistence.test.ts:45` «edits an unpaid order but never calls the edit for a paid order»; `apps/demo/test/postgres/payment-serialization.test.ts:336` «rejects changes to an already confirmed order» |
| WSTG-BUSL-04 | Process Timing | Aplica | Cumple | `packages/pagaqr/test/unit/decision.test.ts:112` «a payment after the attempt expired, or on a cancelled attempt, is late»; `packages/postgres/test/integration/fetch-routes.test.ts:1099` «reports a charge past its expiry as expired, and lets the buyer charge again»; `packages/postgres/test/integration/fetch-routes.test.ts:545` «does not send a QR that expires while it is being resolved»; `packages/pagaqr/test/unit/config.test.ts:121` «every charge expires after 360 seconds or more»; `apps/demo/test/integration/order-opacity.test.ts:11` «looks up and compares alike for a missing or foreign order»; `apps/demo/test/integration/buyer-session.test.ts:141` «shows the order only to its session, with the same not found as an unknown order»; `apps/demo/src/app/pedido/[orderId]/page.tsx:22`; `apps/demo/test/integration/order-opacity.test.ts:11`; `apps/demo/test/integration/buyer-session.test.ts:160`; `apps/demo/test/postgres/payment-routes.test.ts:502` «measures indistinguishable order responses with mixed local samples»; `apps/demo/test/postgres/payment-routes.test.ts:453` |
| WSTG-BUSL-05 | Number of Times a Function Can Be Used Limits | Aplica | Cumple | `packages/postgres/test/integration/start-charge.test.ts:167` «limits pushes to a phone and charges per store, and honours the switch»; `packages/postgres/test/integration/start-charge.test.ts:101` «two simultaneous starts of one order send a single charge»; `packages/postgres/test/integration/concurrency.test.ts:87` «confirms once under two interleaved connections» |
| WSTG-BUSL-06 | Circumvention of Work Flows | Aplica | Cumple | `packages/pagaqr/test/unit/payment.test.ts:6` «allows only forward transitions»; `packages/postgres/test/integration/concurrency.test.ts:243` «a paid order never gets a new attempt under interleaving»; `packages/postgres/test/integration/payment-notice.test.ts:105` «confirms only with the authenticated query»; `packages/postgres/test/integration/payment-notice.test.ts:151` «never confirms a cancelled order» |
| WSTG-BUSL-07 | Defenses Against Application Misuse | Aplica | Cumple | `packages/postgres/test/integration/fetch-routes.test.ts:367` «reports the fourth distinct phone and keeps sessions separate»; `packages/pagaqr/src/adapters/fetch/routes.ts:189`; `packages/pagaqr/src/adapters/logger/index.ts:78`; `docs/compliance/controles-de-la-demo.md:38`; `docs/compliance/operacion-segura.md:73`; `packages/postgres/test/integration/fetch-routes.test.ts:1114` «reports the actual push limit and an opaque access denial» |
| WSTG-BUSL-08 | Upload of Unexpected File Types | No aplica | No aplica | Fuera del alcance evaluado. |
| WSTG-BUSL-09 | Upload of Malicious Files | No aplica | No aplica | Fuera del alcance evaluado. |
| WSTG-BUSL-10 | Payment Functionality (WSTG latest) | Aplica | Cumple | `packages/postgres/test/integration/end-to-end.test.ts:127` «confirms once when notice, redelivery and reconciler race»; `packages/postgres/test/integration/end-to-end.test.ts:180` «charges once when the creation is uncertain, the buyer retries and the notice arrives later»; `packages/pagaqr/test/unit/decision.test.ts:188` «changing one dimension of a confirmed payment never confirms»; `apps/demo/e2e/payment.spec.ts:245` «refuses a charge from another origin» |
