# OWASP API Security Top 10 2023

> Registro de requisitos para OWASP API Security Top 10.
>
> **Última actualización** · 2026-12-05 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · OWASP API Security Top 10, 2023.
- **Fuente** · api-security-top10-2023 (API1-6) y github.com/OWASP/API-Security commit 33cea37b2ffde3e2e62f6b5d79a029a22a846633, editions/2023/en (API7-10).
- **SHA-256** · `c396a9fc70a64ea6bccba608b482a99750f00f0ad6c283d6fbdd5c4d936040a3`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Cumple | 9 |
| Habilita | 1 |

Total de requisitos: 10.

## Hallazgos

Sin hallazgos abiertos.

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| API1:2023 | Broken Object Level Authorization | Aplica | Cumple | `packages/pagaqr/src/adapters/fetch/routes.ts:156`; `packages/postgres/test/integration/fetch-routes.test.ts:178` «keeps unauthorized orders indistinguishable from missing orders»; `apps/demo/test/integration/buyer-session.test.ts:172` «authorizes the payment routes for the owning session only»; `apps/demo/test/postgres/payment-routes.test.ts:282` «hides the timeline from another buyer just like an unknown order» |
| API2:2023 | Broken Authentication | Aplica | Cumple | `apps/demo/test/integration/buyer-session.test.ts:69` «is born with the first order as a secure, script-proof cookie»; `apps/demo/test/integration/buyer-session.test.ts:81` «carries the __Host- prefix over HTTPS and reads only that name there»; `apps/demo/test/postgres/payment-cron.test.ts:99` «answers 401 without the secret and never reaches the SDK»; `packages/postgres/test/integration/notice-answers.test.ts:122` «rejects a bad signature without touching the persistence and logs a security event» |
| API3:2023 | Broken Object Property Level Authorization | Aplica | Cumple | `packages/postgres/test/integration/fetch-routes.test.ts:149` «rejects the amount and unknown fields before the gateway»; `packages/pagaqr/src/adapters/fetch/routes.ts:219`; `packages/postgres/test/integration/fetch-routes.test.ts:815` «follows the buyer through the checkout contract» |
| API4:2023 | Unrestricted Resource Consumption | Aplica | Cumple | `packages/postgres/test/integration/fetch-routes.test.ts:427` «rejects a large cloned body while its other branch stays open»; `packages/postgres/test/integration/fetch-routes.test.ts:609` «bounds the local QR and phone session stores»; `packages/postgres/test/integration/reconcile.test.ts:147` «walks every page and stops at a cursor that does not advance»; `packages/pagaqr/test/integration/notice-http.test.ts:22` «reads the original bytes up to the limit and stops beyond it»; `packages/pagaqr/test/integration/notice-http.test.ts:36` «requires the JSON media type before the SDK handler»; `packages/pagaqr/test/integration/notice-http.test.ts:75` «returns an unavailable response at the deadline while the payment handler is pending»; `apps/demo/test/integration/payment-config.test.ts:189` «bounds the notice even before payment composition finishes»; `apps/demo/test/integration/order-body.test.ts:8` «bounds concurrent order bodies and releases the slot at the read deadline»; `apps/demo/test/integration/buyer-session.test.ts:297` «never creates an order from a JSON stream beyond the byte limit»; `packages/pagaqr/src/adapters/fetch/notice-route.ts:39`; `apps/demo/src/store/order-input.ts:38`; `packages/pagaqr/test/integration/notice-http.test.ts:43` «retains the notice capacity until timed-out payment work settles»; `packages/pagaqr/src/adapters/fetch/notice-route.ts:73` |
| API5:2023 | Broken Function Level Authorization | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-cron.test.ts:99` «answers 401 without the secret and never reaches the SDK»; `apps/demo/test/postgres/payment-cron.test.ts:198` «compares the cron secret in constant time»; `packages/pagaqr/README.md:170`; `packages/pagaqr/README.md:120`; `apps/demo/test/postgres/payment-cron.test.ts:213` «logs an unauthorized cron and a repeated delivery with fixed fields»; `packages/postgres/test/integration/fetch-routes.test.ts:178` «keeps unauthorized orders indistinguishable from missing orders» |
| API6:2023 | Unrestricted Access to Sensitive Business Flows | Aplica | Cumple | `packages/postgres/test/integration/start-charge.test.ts:162` «limits pushes to a phone and charges per store, and honours the switch»; `packages/postgres/test/integration/fetch-routes.test.ts:367` «reports the fourth distinct phone and keeps sessions separate»; `packages/postgres/test/integration/fetch-routes.test.ts:486` «does not charge an existing order while paused» |
| API7:2023 | Server Side Request Forgery | Aplica | Cumple | `packages/pagaqr/test/unit/config.test.ts:71` «production only talks to the gateway's official URL»; `packages/pagaqr/test/integration/pey-transport.test.ts:18` «refuses redirect following for both queries and charge creation»; `packages/pagaqr/test/integration/pey-transport.test.ts:30` «bounds successful replies before interpreting their JSON»; `packages/pagaqr/src/adapters/pey/transport.ts:8` |
| API8:2023 | Security Misconfiguration | Aplica | Cumple | `packages/postgres/test/integration/fetch-routes.test.ts:221` «marks successful and unsuccessful responses private and uncached»; `apps/demo/test/integration/security-headers.test.ts:60` «sends the same-origin referrer policy, nosniff and the permissions policy everywhere»; `packages/postgres/test/integration/fetch-routes.test.ts:1136` «sets nosniff on successful and hidden orders»; `packages/pagaqr/src/adapters/fetch/routes.ts:35` |
| API9:2023 | Improper Inventory Management | Aplica | Cumple | `packages/pagaqr/README.md:124`; `apps/demo/test/integration/payment-preview.test.ts:53` «hides the payment preview in production»; `apps/demo/test/integration/payment-route-modules.test.ts:35` «answers 405 with Allow and no-store to every method outside the contract: %s»; `packages/pagaqr/README.md:120` |
| API10:2023 | Unsafe Consumption of APIs | Aplica | Cumple | `packages/pagaqr/test/integration/pey-queries.test.ts:45` «never turns a failed or malformed query into evidence»; `packages/pagaqr/test/integration/pey-queries.test.ts:143` «never turns a malformed listing or account into evidence»; `packages/pagaqr/test/integration/pey-queries.test.ts:177` «gives no evidence when the query never answers»; `packages/postgres/test/integration/fetch-routes.test.ts:494` «renders the payload when the provider PNG has a damaged chunk»; `packages/pagaqr/test/integration/pey-transport.test.ts:18` «refuses redirect following for both queries and charge creation»; `packages/pagaqr/test/integration/pey-transport.test.ts:30` «bounds successful replies before interpreting their JSON»; `packages/pagaqr/test/integration/startup.test.ts:159` «refuses a 5xx or a timeout for the account in test mode»; `packages/pagaqr/test/integration/startup.test.ts:175` «still refuses a readable account with another CLABE in test mode»; `packages/pagaqr/src/adapters/pey/index.ts:186`; `packages/pagaqr/src/adapters/pey/transport.ts:15`; `packages/pagaqr/test/integration/pey-transport.test.ts:55` «keeps malformed successful creation replies uncertain for QR and push»; `packages/postgres/test/integration/start-charge.test.ts:115` «preserves an uncertain attempt for a malformed gateway success»; `packages/postgres/test/integration/start-charge.test.ts:133` «preserves the uncertain attempt even when the gateway throws»; `packages/pagaqr/src/adapters/pey/transport.ts:8`; `packages/pagaqr/test/integration/startup.test.ts:601` «refuses a redirected account reply in test mode»; `packages/pagaqr/test/integration/startup.test.ts:138` «refuses an exact 404 for the account in test mode»; `packages/pagaqr/test/integration/startup.test.ts:145` «refuses an exact 404 for the account in production»; `apps/demo/test/postgres/payment-routes.test.ts:769` «refuses to start the demo when the test bank account returns 404»; `packages/pagaqr/src/adapters/config/index.ts:87` |
