# OWASP Top 10 2025

> Registro de requisitos para OWASP Top 10.
>
> **Última actualización** · 2026-12-06 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · OWASP Top 10, 2025.
- **Fuente** · en (huella de 0x00_2025-Introduction.md).
- **SHA-256** · `71e4b9124e768a954b4d5b9b6f952dd39fa6044688e8dd5ef7b5aa990a3c7c16`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Cumple | 10 |

Total de requisitos: 10.

## Hallazgos

Sin hallazgos abiertos.

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| A01:2025 | Broken Access Control | Aplica | Cumple | `packages/postgres/test/integration/fetch-routes.test.ts:178` «keeps unauthorized orders indistinguishable from missing orders»; `packages/postgres/test/integration/fetch-routes.test.ts:134` «accepts only POST from the exact store origin»; `apps/demo/test/integration/buyer-session.test.ts:189` «refuses to create or change an order from another origin, or without one»; `apps/demo/e2e/payment.spec.ts:245` «refuses a charge from another origin» |
| A02:2025 | Security Misconfiguration | Aplica | Cumple | `apps/demo/test/integration/security-headers.test.ts:51` «never allows inline scripts without the nonce»; `apps/demo/test/integration/payment-preview.test.ts:53` «hides the payment preview in production»; `packages/pagaqr/test/unit/config.test.ts:156` «refuses any key it does not know, so a skip flag cannot exist»; `packages/pagaqr/src/adapters/fetch/routes.ts:27`; `docs/compliance/controles-de-la-demo.md:38`; `packages/postgres/test/integration/fetch-routes.test.ts:1137` «sets nosniff on successful and hidden orders» |
| A03:2025 | Software Supply Chain Failures | Aplica | Cumple | `docs/security/evidencia/publicacion-0.7.0.md:5`; `docs/security/evidencia/publicacion-0.7.0.md:21`; `docs/security/evidencia/publicacion-0.7.0.md:55`; `pnpm-workspace.yaml:61`; `.github/dependabot.yml:3`; `.github/workflows/ci.yml:22` |
| A04:2025 | Cryptographic Failures | Aplica | Cumple | `packages/pagaqr/src/app/create-pagaqr.ts:67`; `packages/postgres/test/integration/start-charge.test.ts:201` «never stores the phone, only its keyed hash»; `apps/demo/src/pagaqr/config.ts:61`; `docs/runbooks/desplegar-la-demo.md:36`; `docs/compliance/controles-de-la-demo.md:38`; `packages/postgres/README.md:116`; `apps/demo/test/integration/payment-config.test.ts:172` «requires certificate-verifying Postgres for a deployed demo even with a test pey account» |
| A05:2025 | Injection | Aplica | Cumple | `packages/postgres/src/persistence.ts:570`; `packages/postgres/src/roles.ts:18`; `apps/demo/test/integration/boundaries.test.ts:101` «uses no raw HTML, scripts or external resources»; `packages/checkout-react/test/unit/package-boundary.test.ts:60` «never injects HTML»; `apps/demo/test/postgres/payment-routes.test.ts:364` «serves a marked reason as literal text» |
| A06:2025 | Insecure Design | Aplica | Cumple | `packages/pagaqr/test/unit/decision.test.ts:308` «each neighbouring pair of rules keeps its order»; `docs/architecture.md:164`; `docs/security/modelo-de-amenazas.md:3`; `docs/residuos-de-auditoria.md:24`; `packages/pagaqr/src/core/decision.ts:168`; `packages/pagaqr/src/core/decision.ts:205`; `packages/postgres/src/persistence.ts:232`; `packages/postgres/src/persistence.ts:698`; `packages/postgres/test/integration/payment-notice.test.ts:230` «records later discrepancies without offering a confirmed transaction for refund»; `packages/postgres/test/integration/payment-notice.test.ts:253` «excludes a disputed transaction from refunds when its confirmation commits»; `packages/postgres/src/persistence.ts:701`; `packages/pagaqr/README.md:210`; `packages/check/src/contracts/persistence/index.ts:546` «retains a later discrepancy without offering the confirmed payment for refund»; `packages/check/src/contracts/persistence/index.ts:585` «stops offering a disputed payment for refund once the interleaved confirmation commits» |
| A07:2025 | Authentication Failures | Aplica | Cumple | `apps/demo/test/integration/buyer-session.test.ts:109` «replaces a malformed cookie with a new session instead of adopting it»; `apps/demo/test/postgres/payment-cron.test.ts:198` «compares the cron secret in constant time»; `packages/pagaqr/test/integration/notice-receiver.test.ts:94` «rejects a signature outside the five-minute tolerance» |
| A08:2025 | Software or Data Integrity Failures | Aplica | Cumple | `docs/security/evidencia/publicacion-0.7.0.md:5`; `docs/security/evidencia/publicacion-0.7.0.md:21`; `docs/security/evidencia/publicacion-0.7.0.md:38`; `packages/pagaqr/test/integration/notice-receiver.test.ts:24` «verifies the signature over the raw bytes»; `.github/workflows/release.yml:70` |
| A09:2025 | Security Logging and Alerting Failures | Aplica | Cumple | `packages/pagaqr/test/unit/logger.test.ts:75` «never writes a trap value»; `packages/postgres/test/integration/payment-notice.test.ts:300` «announces every recorded incident through the store logger»; `packages/pagaqr/test/unit/logger.test.ts:216` «uses the supplied clock and the fixed component of a security event»; `packages/postgres/test/integration/fetch-routes.test.ts:1114` «reports the actual push limit and an opaque access denial»; `apps/demo/test/postgres/payment-cron.test.ts:213` «logs an unauthorized cron and a repeated delivery with fixed fields»; `packages/postgres/test/integration/payment-notice.test.ts:321` «records authenticated pending and duplicate notices without logging the body»; `apps/demo/test/integration/security-telemetry.test.ts:5` «routes an ambiguous payment and a critical incident to distinct alert priorities»; `apps/demo/test/postgres/payment-routes.test.ts:403` «observes valid attempts, rejected input and authenticated notices at the mounted payment boundary»; `tools/pey-capture/test/integration/capture-receiver.test.ts:127` «logs only the allowed fields on capture, failed signature and unavailable storage»; `apps/demo/src/pagaqr/telemetry.ts:16`; `apps/demo/src/pagaqr/telemetry.ts:47` |
| A10:2025 | Mishandling of Exceptional Conditions | Aplica | Cumple | `packages/pagaqr/test/unit/decision.test.ts:250` «a pending transaction is never an incident, whatever else is wrong»; `packages/pagaqr/test/integration/pey-charges.test.ts:32` «treats a server error or a rate limit as uncertain and a bad request as rejected»; `packages/postgres/test/integration/concurrency.test.ts:184` «a failure between confirming and committing leaves nothing behind»; `packages/postgres/test/integration/fetch-routes.test.ts:733` «preserves the HTTP safety response when the log destination fails» |
