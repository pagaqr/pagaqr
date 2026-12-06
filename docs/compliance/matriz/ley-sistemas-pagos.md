# Ley de Sistemas de Pagos DOF 2002-12-12, última reforma 2025-11-14

> Registro de requisitos para Ley de Sistemas de Pagos.
>
> **Última actualización** · 2026-12-06 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · Ley de Sistemas de Pagos, DOF 2002-12-12, última reforma 2025-11-14.
- **Fuente** · lsp.pdf.
- **SHA-256** · `43eeef86db897e9d52872f6d4cf2d1b8168936e0b0ce8486e24aa9f9b8b87508`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Habilita | 2 |
| No aplica | 2 |

Total de requisitos: 4.

## Hallazgos

Sin hallazgos abiertos.

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| LSP:art.1 | Firmeza de órdenes y estabilidad del sistema de pagos | Indirecto (banco) | Habilita | `docs/architecture.md:164`; `docs/architecture.md:205`; `docs/runbooks/cobro-real-demo.md:60`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/test/integration/reconcile.test.ts:406` «checks already confirmed payments even without open attempts» |
| LSP:art.2.fr.I | Administrador del sistema de pagos | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| LSP:art.2.fr.VII | Participante admitido para cursar órdenes | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| LSP:art.11 | Firmeza e irrevocabilidad de orden aceptada, compensación y liquidación | Indirecto (banco) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:337` «shows a late payment as an incident without confirming or delivering»; `docs/architecture.md:191`; `docs/runbooks/cobro-real-demo.md:60`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `packages/postgres/test/integration/reconcile.test.ts:406` «checks already confirmed payments even without open attempts»; `packages/postgres/test/integration/payment-notice.test.ts:205` «keeps a second payment of the same order as an incident» |
