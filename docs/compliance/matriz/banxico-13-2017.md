# Circular 13/2017 de Banxico DOF 2017-07-04, compilado hasta 1/2025 DOF 2025-02-21

> Registro de requisitos para Circular 13/2017 de Banxico.
>
> **Última actualización** · 2026-12-06 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · Circular 13/2017 de Banxico, DOF 2017-07-04, compilado hasta 1/2025 DOF 2025-02-21.
- **Fuente** · banxico-13-2017.pdf.
- **SHA-256** · `7931d820b3c48c84fd9c28e7705b334e7b17cd95ae1a8efd6ede5ceb458a81c7`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Habilita | 2 |
| No verificable | 3 |
| No aplica | 2 |

Total de requisitos: 7.

## Hallazgos

Sin hallazgos abiertos.

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| BANXICO-13-2017:regla.2a.fr.II-ter | Definición de Mensaje de Cobro | Indirecto (tienda) | Habilita | `packages/pagaqr/src/adapters/pey/index.ts:178`; `packages/pagaqr/src/adapters/fetch/routes.ts:223`; `docs/architecture.md:151`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `packages/pagaqr/src/adapters/fetch/routes.ts:68`; `packages/pagaqr/test/integration/pey-charges.test.ts:18` «creates a QR charge with the exact amount literal» |
| BANXICO-13-2017:regla.2a.fr.IX-bis | Definición de Programa Informático para generar mensajes | Indirecto (tienda) | Habilita | `packages/pagaqr/src/adapters/pey/index.ts:178`; `packages/pagaqr/src/adapters/fetch/routes.ts:223`; `SECURITY.md:35`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `packages/pagaqr/src/adapters/fetch/routes.ts:68`; `packages/pagaqr/test/integration/pey-charges.test.ts:18` «creates a QR charge with the exact amount literal» |
| BANXICO-13-2017:regla.12a-bis.p.1 | Registro y certificación previa del tercero que genera sin participante | Indirecto (proveedor) | No verificable | `packages/pagaqr/src/adapters/pey/index.ts:178`; `packages/pagaqr/src/adapters/fetch/routes.ts:223`; `docs/runbooks/contrato-pey-real.md:3` |
| BANXICO-13-2017:regla.12a-bis.p.2 | Acreditar el registro del generador contratado por participante | Indirecto (banco) | No verificable | `SECURITY.md:35`; `docs/runbooks/contrato-pey-real.md:3` |
| BANXICO-13-2017:regla.15a.fr.XVIII | Generar, procesar y recibir mensajes según normas internas | Indirecto (banco) | No verificable | `packages/pagaqr/src/adapters/pey/index.ts:178`; `packages/pagaqr/src/adapters/fetch/routes.ts:223`; `docs/architecture.md:151` |
| BANXICO-13-2017:regla.18a.p.1 | Facultad de revocar el registro del tercero independiente | No aplica (proveedor) | No aplica | Fuera del alcance evaluado. |
| BANXICO-13-2017:regla.18a.p.2 | Facultad de revocar por cambios en la operación del tercero contratado | No aplica (proveedor) | No aplica | Fuera del alcance evaluado. |
