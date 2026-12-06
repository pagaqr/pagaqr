# ISO/IEC 27002 2022, 3.ª edición, corrección 2022-03

> Registro de requisitos para ISO/IEC 27002.
>
> **Última actualización** · 2026-12-05 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · ISO/IEC 27002, 2022, 3.ª edición, corrección 2022-03.
- **Fuente** · ISO-IEC-FDIS-27002_vista-previa-oficial_en.pdf.
- **SHA-256** · `6c6ce458c647bb4a38898af170bca26132a7dc45bab6368e6f02cc94280814ca`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Habilita | 22 |
| Habilita en parte | 2 |

Total de requisitos: 24.

## Hallazgos

| Requisito | Resultado |
| --- | --- |
| 5.20 | Habilita en parte |
| 8.4 | Habilita en parte |

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| 5.7 | Threat intelligence | Indirecto (tienda) | Habilita | `.github/dependabot.yml:1`; `docs/development/versiones.md:8`; `docs/security/gestion-de-riesgos.md:33`; `docs/security/gestion-de-riesgos.md:91`; `test/repo/supply-chain-gates.test.ts:39` «audits both runtime and development dependencies before integration and publication» |
| 5.17 | Authentication information | Indirecto (tienda) | Habilita | `packages/mcp/test/local-terminal.test.ts:130` «requires Git to exclude the secret path and rejects a tracked file»; `packages/mcp/README.md:20`; `docs/env-reference.md:25`; `docs/runbooks/campana-captura-pey.md:138`; `docs/runbooks/politica-de-llaves.md:1`; `packages/pagaqr/src/adapters/fetch/index.ts:24`; `packages/pagaqr/src/app/create-pagaqr.ts:69`; `docs/runbooks/politica-de-llaves.md:47` |
| 5.19 | Information security in supplier relationships | Indirecto (tienda) | Habilita | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30`; `docs/compliance/responsabilidad-compartida.md:1`; `docs/compliance/responsabilidad-compartida.md:85`; `docs/compliance/proveedores-de-la-demo.md:10`; `docs/compliance/proveedores-de-la-demo.md:21`; `docs/compliance/proveedores-de-la-demo.md:31`; `docs/compliance/proveedores-de-la-demo.md:46` |
| 5.20 | Addressing information security within supplier agreements | Indirecto (tienda) | Habilita en parte | `SECURITY.md:35`; `docs/compliance/responsabilidad-compartida.md:85`; `docs/compliance/responsabilidad-compartida.md:1` |
| 5.21 | Managing information security in the ICT supply chain | Indirecto (tienda) | Habilita | `pnpm-workspace.yaml:61`; `docs/development/versiones.md:8`; `docs/runbooks/publicar-paquetes.md:22`; `docs/security/gestion-de-riesgos.md:80`; `docs/security/gestion-de-riesgos.md:113`; `tools/tarball-smoke/test/integration/installed-shop.test.ts:69` «loads the SDK and Check from installed tarballs only»; `test/repo/supply-chain-gates.test.ts:132` «releases an approved artifact only after matching public npm provenance» |
| 5.22 | Monitoring, review and change management of supplier services | Indirecto (tienda) | Habilita | `.github/workflows/pey-contract.yml:10`; `.github/dependabot.yml:1`; `docs/runbooks/contrato-pey-real.md:3`; `docs/compliance/responsabilidad-compartida.md:1`; `docs/compliance/responsabilidad-compartida.md:85`; `docs/compliance/proveedores-de-la-demo.md:10`; `docs/compliance/proveedores-de-la-demo.md:21`; `docs/compliance/proveedores-de-la-demo.md:31`; `docs/compliance/proveedores-de-la-demo.md:46` |
| 5.24 | Information security incident management planning and preparation | Indirecto (tienda) | Habilita | `SECURITY.md:6`; `docs/runbooks/campana-captura-pey.md:138`; `docs/runbooks/desplegar-la-demo.md:158`; `docs/runbooks/respuesta-a-incidentes.md:1`; `docs/compliance/controles-de-la-demo.md:68`; `docs/compliance/operacion-segura.md:73`; `packages/postgres/test/integration/recovery-drill.test.ts:14` «contains a synthetic payment incident and verifies recovery before reopening» |
| 5.34 | Privacy and protection of PII | Indirecto (tienda) | Habilita | `packages/postgres/test/integration/timeline.test.ts:83` «stores and returns only the closed set of timeline fields»; `docs/architecture.md:274`; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `docs/compliance/controles-de-la-demo.md:132`; `docs/compliance/controles-de-la-demo.md:147`; `docs/compliance/privacidad-del-checkout.md:43`; `apps/demo/test/integration/order-page.test.ts:80` «makes the recorded privacy notice available before choosing a payment channel» |
| 8.4 | Access to source code | Indirecto (tienda) | Habilita en parte | `.github/CODEOWNERS:1`; `.github/workflows/ci.yml:9`; `docs/development/carriles.md:12`; `docs/compliance/responsabilidad-compartida.md:1`; `docs/compliance/responsabilidad-compartida.md:85`; `docs/security/acceso-al-codigo.md:5` |
| 8.8 | Management of technical vulnerabilities | Indirecto (tienda) | Habilita | `test/repo/repository-security.test.ts:129` «finds a synthetic pey signing secret in earlier branch history»; `.github/dependabot.yml:1`; `SECURITY.md:21`; `docs/security/gestion-de-riesgos.md:100`; `docs/security/gestion-de-riesgos.md:91`; `test/repo/supply-chain-gates.test.ts:39` «audits both runtime and development dependencies before integration and publication» |
| 8.9 | Configuration management | Indirecto (tienda) | Habilita | `packages/pagaqr/src/adapters/config/index.ts:69`; `docs/env-reference.md:23` |
| 8.11 | Data masking | Indirecto (tienda) | Habilita | `packages/pagaqr/src/app/create-pagaqr.ts:69`; `packages/pagaqr/src/adapters/logger/index.ts:36`; `docs/compliance/controles-de-la-demo.md:29`; `docs/security/inventario-de-registros.md:20`; `packages/pagaqr/test/unit/logger.test.ts:128` «masks only a ten digit phone on events that allow it»; `packages/pagaqr/test/unit/logger.test.ts:75` «never writes a trap value» |
| 8.12 | Data leakage prevention | Indirecto (tienda) | Habilita | `apps/demo/e2e/payment.spec.ts:314` «shows no sentinel value on success or error»; `.github/workflows/ci.yml:241`; `docs/runbooks/desplegar-la-demo.md:30`; `docs/compliance/operacion-segura.md:1`; `packages/pagaqr/test/unit/logger.test.ts:75` «never writes a trap value» |
| 8.15 | Logging | Indirecto (tienda) | Habilita | `packages/pagaqr/test/unit/logger.test.ts:216` «uses the supplied clock and the fixed component of a security event»; `packages/pagaqr/test/unit/logger.test.ts:75` «never writes a trap value»; `packages/postgres/test/integration/fetch-routes.test.ts:1113` «reports the actual push limit and an opaque access denial»; `apps/demo/test/postgres/payment-cron.test.ts:213` «logs an unauthorized cron and a repeated delivery with fixed fields»; `packages/postgres/test/integration/payment-notice.test.ts:321` «records authenticated pending and duplicate notices without logging the body»; `docs/security/inventario-de-registros.md:20` |
| 8.16 | Monitoring activities | Indirecto (tienda) | Habilita | `packages/check/test/integration/mutation-attribution.test.ts:89` «rejects an unrelated failure as mutation evidence»; `.github/workflows/ci.yml:298`; `docs/runbooks/desplegar-la-demo.md:142`; `.github/workflows/production-monitor.yml:3`; `test/repo/deploy-verify.test.ts:542` «is green only when the verification step succeeded»; `test/repo/operational-workflows.test.ts:147` «checks the approved checkout on the monitor schedule and reports a failure separately»; `test/repo/operational-workflows.test.ts:164` «routes the manual synthetic exercise to an isolated issue rather than the live monitor»; `docs/security/monitor-de-la-demo.md:11`; evidencia adicional en el registro de auditoría |
| 8.24 | Use of cryptography | Indirecto (tienda) | Habilita | `packages/pagaqr/src/adapters/fetch/index.ts:22`; `packages/pagaqr/src/app/create-pagaqr.ts:69`; `docs/runbooks/campana-captura-pey.md:26`; `docs/env-reference.md:25`; `docs/runbooks/politica-de-llaves.md:1`; `packages/pagaqr/src/adapters/fetch/index.ts:24`; `docs/runbooks/politica-de-llaves.md:47` |
| 8.25 | Secure development life cycle | Indirecto (tienda) | Habilita | `.github/workflows/ci.yml:298`; `docs/architecture.md:318`; `docs/development/infraestructura-ci.md:32`; `docs/compliance/operacion-segura.md:62`; `docs/compliance/operacion-segura.md:73`; `test/repo/supply-chain-gates.test.ts:27` «pins every external action in the repository workflows»; `test/repo/supply-chain-gates.test.ts:132` «releases an approved artifact only after matching public npm provenance»; `apps/demo/test/postgres/payment-routes.test.ts:403` «observes valid attempts, rejected input and authenticated notices at the mounted payment boundary» |
| 8.26 | Application security requirements | Indirecto (tienda) | Habilita | `packages/check/README.md:18`; `docs/architecture.md:164`; `docs/architecture.md:215`; `docs/compliance/responsabilidad-compartida.md:1`; `docs/compliance/responsabilidad-compartida.md:85`; `packages/pagaqr/test/integration/startup.test.ts:369` «refuses a gateway URL different from the validated configuration»; `packages/postgres/src/roles.ts:14` |
| 8.27 | Secure system architecture and engineering principles | Indirecto (tienda) | Habilita | `.dependency-cruiser.cjs:31`; `packages/postgres/test/integration/migrations.test.ts:128` «keeps the order timeline insert-only for the application role»; `packages/postgres/README.md:24`; `docs/architecture.md:318`; `docs/architecture.md:229` |
| 8.28 | Secure coding | Indirecto (tienda) | Habilita | `packages/postgres/test/integration/timeline.test.ts:83` «stores and returns only the closed set of timeline fields»; `apps/demo/test/postgres/payment-routes.test.ts:175` «hands the notice to the SDK with its exact bytes»; `docs/architecture.md:318`; `docs/development/infraestructura-ci.md:32`; `docs/compliance/operacion-segura.md:62`; `docs/compliance/operacion-segura.md:73`; `test/repo/supply-chain-gates.test.ts:27` «pins every external action in the repository workflows»; `test/repo/supply-chain-gates.test.ts:132` «releases an approved artifact only after matching public npm provenance»; `apps/demo/test/postgres/payment-routes.test.ts:403` «observes valid attempts, rejected input and authenticated notices at the mounted payment boundary» |
| 8.29 | Security testing in development and acceptance | Indirecto (tienda) | Habilita | `packages/check/test/integration/mutation-attribution.test.ts:89` «rejects an unrelated failure as mutation evidence»; `packages/check/README.md:52`; `docs/development/infraestructura-ci.md:32` |
| 8.31 | Separation of development, test and production environments | Indirecto (tienda) | Habilita | `packages/check/src/cli/index.ts:138`; `packages/check/README.md:15`; `docs/env-reference.md:25` |
| 8.32 | Change management | Indirecto (tienda) | Habilita | `.github/workflows/deploy-verify.yml:9`; `.github/workflows/ci.yml:298`; `docs/runbooks/desplegar-la-demo.md:80`; `docs/compliance/operacion-segura.md:62`; `docs/compliance/operacion-segura.md:73`; `test/repo/supply-chain-gates.test.ts:27` «pins every external action in the repository workflows»; `test/repo/supply-chain-gates.test.ts:132` «releases an approved artifact only after matching public npm provenance»; `apps/demo/test/postgres/payment-routes.test.ts:403` «observes valid attempts, rejected input and authenticated notices at the mounted payment boundary» |
| 8.33 | Test information | Indirecto (tienda) | Habilita | `apps/demo/e2e/payment.spec.ts:314` «shows no sentinel value on success or error»; `packages/check/README.md:52`; `docs/runbooks/campana-captura-pey.md:198`; `docs/development/infraestructura-ci.md:32` |
