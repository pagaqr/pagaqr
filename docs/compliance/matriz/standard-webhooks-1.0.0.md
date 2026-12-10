# Standard Webhooks 1.0.0 (commit 3d65b1824b6697f05a5a4584e7062bd23512fc8e)

> Registro de requisitos para Standard Webhooks.
>
> **Última actualización** · 2026-12-06 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · Standard Webhooks, 1.0.0 (commit 3d65b1824b6697f05a5a4584e7062bd23512fc8e).
- **Fuente** · <https://raw.githubusercontent.com/standard-webhooks/standard-webhooks/3d65b1824b6697f05a5a4584e7062bd23512fc8e/spec/standard-webhooks.md>.
- **SHA-256** · `4b48a873bf19e2cc3235321afb88bde51647f6e0c08d367c4f134182cf18fef7`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Cumple | 8 |
| Habilita | 1 |
| No verificable | 3 |
| No aplica | 7 |

Total de requisitos: 19.

## Hallazgos

Sin hallazgos abiertos.

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| "Thin" vs "full" payloads | "Thin" vs "full" payloads | No aplica | No aplica | Fuera del alcance evaluado. |
| Asymmetric signatures (v2a) | Asymmetric signatures (v2a) | No aplica | No aplica | Fuera del alcance evaluado. |
| Deliverability and reliability | Deliverability and reliability (retries until success; the consumer must tolerate redelivery) | Aplica | Cumple | `packages/pagaqr/src/app/notice-handler.ts:149`; `packages/postgres/test/integration/payment-notice.test.ts:137` «answers 503 when the database fails, and the retry confirms»; `packages/postgres/test/integration/reconcile.test.ts:78` «matches the lost payment by its charge» |
| Delivery success and failure | Delivery success and failure (2xx success; 3xx failure; 410 disables the endpoint) | Aplica | No verificable | `packages/pagaqr/src/app/notice-handler.ts:45`; `packages/pagaqr/src/adapters/fetch/notice-route.ts:12`; `docs/runbooks/desplegar-la-demo.md:74`; `packages/pagaqr/README.md:129`; `packages/pagaqr/README.md:120`; `packages/pagaqr/README.md:145`; `docs/residuos-de-auditoria.md:210` |
| Endpoint management API | Endpoint management API | No aplica | No aplica | Fuera del alcance evaluado. |
| Enforcing HTTPS | Enforcing HTTPS (webhook endpoints served only over HTTPS) | Aplica | Cumple | `apps/demo/src/pagaqr/config.ts:78`; `apps/demo/src/proxy.ts:20`; `docs/residuos-de-auditoria.md:211`; `packages/pagaqr/README.md:146`; `docs/runbooks/desplegar-la-demo.md:95`; `docs/compliance/matriz/evidencia-operativa/atestacion-operativa-demo.md:7`; evidencia adicional en el registro de auditoría |
| Event types | Event types (one schema per event type; consumers handle the types they expect) | Aplica | Cumple | `packages/pagaqr/src/adapters/pey/index.ts:101`; `packages/pagaqr/test/integration/notice-receiver.test.ts:133` «gives no notice for a type pey does not document»; `packages/postgres/test/integration/notice-answers.test.ts:145` «records an authentic notice it cannot settle and answers 200» |
| Multiple endpoints (fanout) | Multiple endpoints (fanout) | No aplica | No aplica | Fuera del alcance evaluado. |
| Payload size | Payload size (keep payloads small, usually under 20 KB) | Aplica | Cumple | `packages/pagaqr/test/integration/notice-receiver.test.ts:82` «refuses a body over 64 KiB before verifying»; `packages/pagaqr/test/integration/notice-http.test.ts:22` «reads the original bytes up to the limit and stops beyond it»; `packages/pagaqr/src/adapters/fetch/notice-route.ts:7`; `packages/pagaqr/src/adapters/fetch/notice-route.ts:52` |
| Payload structure | Payload structure (type, timestamp, data in the HTTP body, JSON) | Indirecto (proveedor) | Habilita | `docs/architecture.md:177`; `packages/pagaqr/src/adapters/pey/index.ts:92`; `packages/pagaqr/test/integration/notice-receiver.test.ts:61` «reads the pey notice with its exact amount literal and its charge»; `packages/pagaqr/test/integration/notice-receiver.test.ts:127` «gives no notice for a body that is not a complete pey notice» |
| Request timeouts | Request timeouts (the consumer answers within the producer's 15 to 30 s) | Aplica | No verificable | `packages/pagaqr/src/adapters/pey/index.ts:111`; `packages/pagaqr/src/adapters/pey/index.ts:190`; `packages/pagaqr/test/integration/pey-queries.test.ts:177` «gives no evidence when the query never answers»; `apps/demo/src/pagaqr/compose.ts:41`; `packages/pagaqr/src/app/notice-handler.ts:84`; `packages/pagaqr/test/integration/notice-http.test.ts:75` «returns an unavailable response at the deadline while the payment handler is pending»; `apps/demo/test/integration/payment-config.test.ts:197` «bounds the notice even before payment composition finishes»; `docs/residuos-de-auditoria.md:207` |
| Server side request forgery (SSRF) | Server side request forgery (SSRF) | No aplica | No aplica | Fuera del alcance evaluado. |
| Signature scheme | Signature scheme, symmetric v1 (HMAC-SHA256 over msg_id.timestamp.payload; whsec_ secret of 24 to 64 bytes) | Aplica | Cumple | `packages/pagaqr/src/adapters/fetch/index.ts:35`; `packages/pagaqr/src/core/config.ts:137`; `packages/pagaqr/test/unit/config.test.ts:45` «requires at least one Standard Webhooks secret of 24 to 64 bytes»; `packages/pagaqr/test/integration/notice-receiver.test.ts:24` «verifies the signature over the raw bytes»; `packages/pagaqr/test/integration/notice-receiver.test.ts:45` «rejects a body with one byte changed» |
| Static source IPs | Static source IPs (producer publishes its delivery addresses) | Indirecto (proveedor) | No verificable | Evidencia externa o de ejecución en el registro de auditoría. |
| Verifying signatures | Verifying signatures (constant-time comparison, timestamp tolerance, webhook-id as idempotency key) | Aplica | Cumple | `packages/pagaqr/test/integration/notice-receiver.test.ts:94` «rejects a signature outside the five-minute tolerance»; `packages/postgres/src/persistence.ts:570`; `packages/postgres/test/integration/concurrency.test.ts:161` «rejects a second confirmation, transaction or notice in the database»; `packages/postgres/test/integration/end-to-end.test.ts:196` «redelivers after a 503 with the same id and confirms once»; evidencia adicional en el registro de auditoría |
| Visibility into failures and manual retries | Visibility into failures and manual retries | No aplica | No aplica | Fuera del alcance evaluado. |
| Webhook endpoint verification (extension) | Webhook endpoint verification (extension) | No aplica | No aplica | Fuera del alcance evaluado. |
| Webhook headers | Webhook headers (webhook-id, webhook-timestamp, space-delimited webhook-signature list) | Aplica | Cumple | `packages/pagaqr/src/adapters/fetch/index.ts:28`; `packages/pagaqr/test/integration/notice-receiver.test.ts:35` «reads the headers whatever their case»; `packages/pagaqr/test/integration/notice-receiver.test.ts:29` «accepts a signature from any secret of the rotation list»; evidencia adicional en el registro de auditoría |
| Webhook metadata | Webhook metadata (attempt timestamp and unique id, both authenticated by the signature) | Aplica | Cumple | `packages/pagaqr/src/adapters/fetch/index.ts:30`; `packages/pagaqr/test/integration/notice-receiver.test.ts:108` «rejects incomplete headers»; `packages/pagaqr/test/integration/notice-receiver.test.ts:94` «rejects a signature outside the five-minute tolerance»; evidencia adicional en el registro de auditoría |
