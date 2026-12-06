# CISA Secure by Design Pledge 2024-05

> Registro de requisitos para CISA Secure by Design Pledge.
>
> **Última actualización** · 2026-12-06 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · CISA Secure by Design Pledge, 2024-05.
- **Fuente** · CISA_Secure-by-Design-Pledge_en.pdf · <https://www.cisa.gov/securebydesign/pledge>.
- **SHA-256** · Fuente citada por URL y versión.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Cumple | 5 |
| Habilita | 2 |

Total de requisitos: 7.

## Hallazgos

Sin hallazgos abiertos.

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| CISA-SbD-1 | Multi-factor authentication | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| CISA-SbD-2 | Default passwords | Aplica | Cumple | `packages/pagaqr/test/integration/startup.test.ts:496` «rejects documented test identities in production without store-provided lists»; `packages/pagaqr/test/integration/startup.test.ts:540` «blocks alternate encodings of the same synthetic signing key»; `test/repo/stack-password.test.ts:4` «requires an explicit password everywhere the stack injects it»; `packages/pagaqr/test/integration/startup.test.ts:558` «starts in test with the documented pey test CLABE»; `packages/pagaqr/test/integration/startup.test.ts:580` «refuses the documented pey test CLABE before calling the account in production»; `packages/pagaqr/test/integration/startup.test.ts:159` «refuses a 5xx or a timeout for the account in test mode»; `packages/pagaqr/test/integration/startup.test.ts:175` «still refuses a readable account with another CLABE in test mode»; `compose.yaml:10`; `packages/pagaqr/test/integration/startup.test.ts:138` «refuses an exact 404 for the account in test mode»; `packages/pagaqr/test/integration/startup.test.ts:145` «refuses an exact 404 for the account in production»; `packages/pagaqr/src/adapters/config/index.ts:87` |
| CISA-SbD-3 | Reducing entire classes of vulnerability | Aplica | Cumple | `tools/tarball-smoke/test/integration/installed-shop.test.ts:155` «verifies and detects every shipped control through installed Check»; `docs/architecture.md:77`; `pagaqr.check.json:3`; `test/repo/risk-matrix.test.ts:127` «maps all published risks to their coverage decision and executable proof»; `test/repo/risk-check-report.test.ts:44` «keeps the external part of a tested risk in the report»; evidencia adicional en el registro de auditoría |
| CISA-SbD-4 | Security patches | Indirecto (tienda) | Habilita | `SECURITY.md:44`; `.github/dependabot.yml:1`; `SECURITY.md:3`; `SECURITY.md:38`; `.github/workflows/release.yml:100`; `docs/security/revision-de-controles.md:17` |
| CISA-SbD-5 | Vulnerability disclosure policy | Aplica | Cumple | `SECURITY.md:8`; `SECURITY.md:3`; `SECURITY.md:38`; `SECURITY.md:10`; evidencia adicional en el registro de auditoría |
| CISA-SbD-6 | CVEs | Aplica | Cumple | `SECURITY.md:18`; `SECURITY.md:3`; `SECURITY.md:38` |
| CISA-SbD-7 | Evidence of intrusions | Indirecto (tienda) | Habilita | `packages/pagaqr/src/adapters/logger/index.ts:75`; `packages/pagaqr/src/app/notice-handler.ts:104`; `packages/postgres/migrations/008_order_timeline.sql:1`; `packages/pagaqr/README.md`; `docs/compliance/controles-de-la-demo.md:52`; `docs/security/inventario-de-registros.md:20`; `apps/demo/test/postgres/payment-routes.test.ts:403` «observes valid attempts, rejected input and authenticated notices at the mounted payment boundary»; `apps/demo/test/integration/security-telemetry.test.ts:5` «routes an ambiguous payment and a critical incident to distinct alert priorities» |
