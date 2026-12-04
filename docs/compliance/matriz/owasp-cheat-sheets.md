# OWASP Cheat Sheet Series: Third Party Payment Gateway Integration y Webhook Security sin versión; CheatSheetSeries commit a35ce33e406f6e7fe9053ea95c9de56b2a7fbdbe (consulta 2026-12-03)

> Registro de requisitos para OWASP Cheat Sheet Series: Third Party Payment Gateway Integration y Webhook Security.
>
> **Última actualización** · 2026-12-04 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · OWASP Cheat Sheet Series: Third Party Payment Gateway Integration y Webhook Security, sin versión; CheatSheetSeries commit a35ce33e406f6e7fe9053ea95c9de56b2a7fbdbe (consulta 2026-12-03).
- **Fuente** · <https://github.com/OWASP/CheatSheetSeries/tree/a35ce33e406f6e7fe9053ea95c9de56b2a7fbdbe/cheatsheets> (Payment Gateway d87347a7…, Webhook fc4ceeef…).
- **SHA-256** · Fuente citada por URL y versión.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Cumple | 22 |
| Habilita | 4 |
| Habilita en parte | 1 |
| No verificable | 1 |
| No aplica | 2 |

Total de requisitos: 30.

## Hallazgos

| Requisito | Resultado |
| --- | --- |
| PG-L5 | Habilita en parte |

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| PG-1.1 | Sending order data: validate all cart details (product ids, prices, discounts) on the backend | Indirecto (tienda) | Habilita | `docs/architecture.md:153`; `packages/pagaqr/src/app/create-pagaqr.ts:104`; `packages/pagaqr/README.md:97`; `apps/demo/test/unit/orders.test.ts:35` «ignores any price sent by the browser»; `docs/compliance/operacion-segura.md:1`; `packages/pagaqr/src/adapters/fetch/routes.ts:183` |
| PG-1.2 | Sending order data: recalculate totals server-side using trusted data before order creation | Aplica | Cumple | `packages/postgres/test/integration/start-charge.test.ts:76` «charges the server snapshot amount»; `packages/postgres/test/integration/fetch-routes.test.ts:149` «rejects the amount and unknown fields before the gateway»; `apps/demo/test/unit/orders.test.ts:25` «computes every line and the total from the catalog» |
| PG-2.2 | Webhook: always verify the payment status server-side with the gateway's API before fulfilling | Aplica | Cumple | `packages/pagaqr/src/app/notice-handler.ts:117`; `packages/postgres/test/integration/payment-notice.test.ts:105` «confirms only with the authenticated query» |
| PG-2.3 | Webhook: match the expected amount, currency and order id | Aplica | Cumple | `packages/pagaqr/test/unit/decision.test.ts:61` «a payment that matches no reserved attempt is an incident»; `packages/pagaqr/test/unit/decision.test.ts:83` «only a CoDi payment in pesos of the channel's payable type can confirm»; `packages/pagaqr/test/unit/decision.test.ts:146` «the base is compared with the order total to the cent»; `packages/pagaqr/test/unit/decision.test.ts:188` «changing one dimension of a confirmed payment never confirms» |
| PG-2.4 | Webhook: validate the authenticity of callbacks (HMAC signatures, secret tokens) | Aplica | Cumple | `packages/pagaqr/test/integration/notice-receiver.test.ts:53` «rejects a signature made with another secret»; `packages/postgres/test/integration/notice-answers.test.ts:122` «rejects a bad signature without touching the persistence and logs a security event» |
| PG-2.5 | Webhook: implement idempotency, processing an order once however many times the callback arrives | Aplica | Cumple | `packages/postgres/test/integration/end-to-end.test.ts:127` «confirms once when notice, redelivery and reconciler race»; `packages/postgres/test/integration/concurrency.test.ts:161` «rejects a second confirmation, transaction or notice in the database» |
| PG-2.6 | Webhook: treat checkout expiry separately from signature freshness; reconcile late notifications instead of discarding them | Aplica | Cumple | `packages/postgres/test/integration/reconcile.test.ts:178` «keeps a payment made in time after its attempt expired»; `packages/postgres/test/integration/persistence.test.ts:192` «keeps a payment for an attempt that is no longer pending as a late payment» |
| PG-2.7 | Webhook: only server-to-server callbacks are trusted for payment verification and fulfillment | Aplica | Cumple | `packages/pagaqr/src/app/create-pagaqr.ts:173`; `packages/checkout-react/test/unit/status-polling.test.tsx:141` «never declares the charge expired on its own clock»; `packages/postgres/test/integration/fetch-routes.test.ts:917` «reads the status without reaching the gateway» |
| PG-2.8 | Webhook: log all callback attempts for forensic analysis | Aplica | Cumple | `packages/pagaqr/src/adapters/logger/index.ts:73`; `packages/postgres/src/persistence.ts:570`; `packages/pagaqr/src/app/notice-handler.ts:139`; `packages/pagaqr/src/app/settled-decision.ts:18`; `packages/pagaqr/test/integration/notice-http.test.ts:99` «classifies every POST result using only a fixed outcome»; `packages/postgres/test/integration/notice-answers.test.ts:111` «verifies the signature over the raw bytes and answers without endless retries»; `docs/security/inventario-de-registros.md:3` |
| PG-L1 | Logging: log all payment attempts (initiation, redirects, callbacks) with timestamps and IPs | Indirecto (tienda) | Habilita | `packages/postgres/migrations/008_order_timeline.sql:2`; `apps/demo/test/postgres/payment-routes.test.ts:240` «shows one payment and delivery in the buyer timeline»; `docs/compliance/operacion-segura.md:1`; `apps/demo/test/postgres/payment-routes.test.ts:385` «observes valid attempts, rejected input and authenticated notices at the mounted payment boundary»; `test/repo/runtime-telemetry.test.ts:37` «keeps store and SDK logging on their declared output channel»; `docs/compliance/operacion-segura.md:13` |
| PG-L2a | Alert on unexpected order statuses, e.g. «Paid» without any gateway confirmation | Aplica | Cumple | `packages/postgres/test/integration/reconcile.test.ts:406` «checks already confirmed payments even without open attempts»; `packages/postgres/test/integration/reconcile.test.ts:435` «preserves an unknown result after a failed account listing»; `packages/pagaqr/src/app/reconciler.ts:109` |
| PG-L2b | Alert on excessive callback attempts for the same order | Aplica | Cumple | `packages/pagaqr/src/app/settled-decision.ts:31`; `packages/pagaqr/src/app/settled-decision.ts:18`; `apps/demo/test/integration/security-telemetry.test.ts:46` «signals repeated failures by payment and repeated notices by attempt at their threshold»; `docs/security/inventario-de-registros.md:3`; `docs/compliance/operacion-segura.md:90` |
| PG-L2c | Alert on payment failures followed by repeated attempts with identical data | Aplica | Cumple | `packages/postgres/test/integration/start-charge.test.ts:162` «limits pushes to a phone and charges per store, and honours the switch»; `packages/pagaqr/src/adapters/fetch/routes.ts:180`; `packages/pagaqr/src/adapters/logger/index.ts:78`; `apps/demo/test/integration/security-telemetry.test.ts:46` «signals repeated failures by payment and repeated notices by attempt at their threshold»; `docs/security/inventario-de-registros.md:3`; `docs/compliance/operacion-segura.md:90` |
| PG-L3 | Log callback identifiers, validation outcomes and order correlation instead of raw headers and bodies; exclude credentials and personal data | Aplica | Cumple | `packages/pagaqr/test/unit/logger.test.ts:33` «filters event names and allows only their own fields»; `packages/pagaqr/test/unit/logger.test.ts:75` «never writes a trap value»; `packages/pagaqr/test/unit/logger.test.ts:116` «reports only an allowed error name and never error details»; `apps/demo/test/postgres/privacy-evidence.test.ts:16` «audits authorized evidence reads without storing an order identifier or receipt»; `docs/security/inventario-de-registros.md:3`; `docs/compliance/conservacion-y-expediente.md:32`; `apps/demo/README.md:154` |
| PG-L4 | Do not retain sensitive authentication data (card verification codes, PIN) after authorization | No aplica | No aplica | Fuera del alcance evaluado. |
| PG-L5 | Incorporate fraud and risk scoring to detect carding and other suspicious activity during payment execution | Indirecto (tienda) | Habilita en parte | `packages/postgres/test/integration/fetch-routes.test.ts:367` «reports the fourth distinct phone and keeps sessions separate»; `packages/pagaqr/README.md:100`; `docs/compliance/operacion-segura.md:1` |
| WH-01 | TLS 1.2 or higher with a trusted CA certificate (subscriber) | Aplica | No verificable | `apps/demo/src/pagaqr/config.ts:74`; `docs/runbooks/desplegar-la-demo.md:73`; `packages/pagaqr/README.md:129`; `packages/pagaqr/README.md:120`; `packages/pagaqr/README.md:145`; `docs/residuos-de-auditoria.md:209` |
| WH-02 | HMAC-SHA256 signature verified on every delivery with a constant-time comparison | Aplica | Cumple | `packages/pagaqr/test/integration/notice-receiver.test.ts:24` «verifies the signature over the raw bytes»; `packages/pagaqr/test/integration/notice-receiver.test.ts:45` «rejects a body with one byte changed»; evidencia adicional en el registro de auditoría |
| WH-03 | One secret per webhook, stored in a secrets manager | Indirecto (tienda) | Habilita | `packages/pagaqr/test/integration/startup.test.ts:430` «rejects secrets exposed by the actual process environment»; `apps/demo/test/integration/boundaries.test.ts:88` «never reads payment secrets from the store code»; `docs/runbooks/desplegar-la-demo.md:43` |
| WH-04 | Planned rotation with an overlap window: accept any matching signature | Aplica | Cumple | `packages/pagaqr/test/integration/notice-receiver.test.ts:29` «accepts a signature from any secret of the rotation list»; `docs/env-reference.md:52` |
| WH-05 | Compromised secret: stop accepting the revoked secret | Aplica | Cumple | `packages/pagaqr/test/integration/notice-receiver.test.ts:53` «rejects a signature made with another secret»; `packages/pagaqr/test/integration/notice-receiver.test.ts:142` «accepts the new signing secret and rejects the retired one after the overlap»; `docs/runbooks/politica-de-llaves.md:21` |
| WH-06 | Authenticated timestamp and event id: enforce freshness and deduplication | Aplica | Cumple | `packages/pagaqr/test/integration/notice-receiver.test.ts:94` «rejects a signature outside the five-minute tolerance»; `packages/postgres/test/integration/end-to-end.test.ts:196` «redelivers after a 503 with the same id and confirms once» |
| WH-07 | Replay cache retention of at least twice the tolerance, plus a separate processing record across retries | Aplica | Cumple | `packages/pagaqr/src/app/notice-handler.ts:139`; `packages/postgres/migrations/001_initial.sql:23`; `packages/postgres/migrations/002_lifecycle.sql:28`; `packages/postgres/test/integration/notice-answers.test.ts:217` «deduplicates a signed notice across two tolerance windows while keeping its first receipt»; `docs/security/inventario-de-registros.md:3` |
| WH-08 | Idempotent, order-independent processing | Aplica | Cumple | `packages/postgres/test/integration/end-to-end.test.ts:127` «confirms once when notice, redelivery and reconciler race»; `packages/postgres/test/integration/end-to-end.test.ts:151` «keeps a second payment that races the first as an incident»; `packages/postgres/test/integration/payment-notice.test.ts:205` «keeps a second payment of the same order as an incident» |
| WH-09 | Rate limiting: 429 plus an asynchronous queue (subscriber) | Indirecto (tienda) | Habilita | `packages/postgres/test/integration/notice-answers.test.ts:134` «refuses an oversized notice before touching anything»; `packages/postgres/test/integration/notice-answers.test.ts:122` «rejects a bad signature without touching the persistence and logs a security event»; `docs/compliance/operacion-segura.md:1`; `packages/postgres/test/integration/notice-answers.test.ts:252` «waits for durable queue admission and retries pending settlement without duplicating it»; `docs/compliance/operacion-segura.md:3` |
| WH-10 | Payload size limit and schema validation | Aplica | Cumple | `packages/pagaqr/test/integration/notice-receiver.test.ts:82` «refuses a body over 64 KiB before verifying»; `packages/pagaqr/test/integration/notice-receiver.test.ts:127` «gives no notice for a body that is not a complete pey notice»; `packages/pagaqr/test/integration/notice-http.test.ts:22` «reads the original bytes up to the limit and stops beyond it»; `packages/pagaqr/test/integration/notice-http.test.ts:36` «requires the JSON media type before the SDK handler»; `packages/pagaqr/src/adapters/fetch/notice-route.ts:51`; `packages/pagaqr/src/adapters/pey/index.ts:120` |
| WH-11 | POST only, 405 for other methods | Aplica | Cumple | `packages/postgres/test/integration/end-to-end.test.ts:229` «confirms a notice delivered over HTTP with its raw bytes»; `apps/demo/test/integration/payment-route-modules.test.ts:35` «answers 405 with Allow and no-store to every method outside the contract: %s» |
| WH-12 | Generic errors: 400 malformed, 401 bad signature | Aplica | Cumple | `packages/pagaqr/src/app/notice-handler.ts:139`; `packages/pagaqr/src/adapters/fetch/notice-route.ts:18`; `packages/postgres/test/integration/notice-answers.test.ts:122` «rejects a bad signature without touching the persistence and logs a security event»; `packages/postgres/test/integration/notice-answers.test.ts:145` «records an authentic notice it cannot settle and answers 200»; `packages/pagaqr/test/integration/notice-http.test.ts:99` «classifies every POST result using only a fixed outcome»; `packages/postgres/test/integration/notice-answers.test.ts:111` «verifies the signature over the raw bytes and answers without endless retries»; `docs/security/inventario-de-registros.md:3` |
| WH-13 | Structured logs without secrets or full bodies | Aplica | Cumple | `packages/pagaqr/test/unit/logger.test.ts:75` «never writes a trap value»; `packages/pagaqr/src/app/notice-handler.ts:103` |
| WH-14 | SSRF checks on callback URLs at connect time | No aplica | No aplica | Fuera del alcance evaluado. |
