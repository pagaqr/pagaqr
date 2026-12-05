# Ley de Instituciones de Crédito DOF 1990-07-18, última reforma 2025-11-14

> Registro de requisitos para Ley de Instituciones de Crédito.
>
> **Última actualización** · 2026-12-05 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · Ley de Instituciones de Crédito, DOF 1990-07-18, última reforma 2025-11-14.
- **Fuente** · lic.pdf.
- **SHA-256** · `98225a423eaa3dc47c9ec4ddb49ef8b188ed7f8e7e9ef17323a1c33e47e4284d`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| No verificable | 2 |
| No aplica | 9 |

Total de requisitos: 11.

## Hallazgos

Sin hallazgos abiertos.

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| LIC:art.142.fr.I | Excepción por titular de procuración federal o delegado | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| LIC:art.142.fr.II | Excepción por procuración de justicia local | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| LIC:art.142.fr.III | Excepción de justicia militar | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| LIC:art.142.fr.IV | Excepción por fines fiscales de autoridad hacendaria | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| LIC:art.142.fr.IX | Excepción por fiscalización electoral | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| LIC:art.142.fr.V | Excepción de SHCP conforme al artículo 115 | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| LIC:art.142.fr.VI | Excepción de Tesorería para vigilancia | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| LIC:art.142.fr.VII | Excepción de ASF por fiscalización | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| LIC:art.142.fr.VIII | Excepción por autoridad de responsabilidades públicas | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| LIC:art.142.p.1 | Confidencialidad bancaria y revelación a personas autorizadas | Indirecto (banco) | No verificable | `apps/demo/e2e/payment.spec.ts:314` «shows no sentinel value on success or error»; `packages/postgres/test/integration/timeline.test.ts:83` «stores and returns only the closed set of timeline fields»; `apps/demo/test/postgres/payment-routes.test.ts:282` «hides the timeline from another buyer just like an unknown order»; `SECURITY.md:35`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `docs/residuos-de-auditoria.md:220` |
| LIC:art.142.p.judicial | Entrega por requerimiento de autoridad judicial en juicio | Indirecto (banco) | No verificable | `SECURITY.md:35` |
