# Ley para Regular las Instituciones de Tecnología Financiera DOF 2018-03-09, última reforma 2025-11-14

> Registro de requisitos para Ley para Regular las Instituciones de Tecnología Financiera.
>
> **Última actualización** · 2026-12-06 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · Ley para Regular las Instituciones de Tecnología Financiera, DOF 2018-03-09, última reforma 2025-11-14.
- **Fuente** · lritf.pdf.
- **SHA-256** · `d6f645e6a7d3c2eeb46905d4d24ecd8e078907057dc034cda715abf019ce8491`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Cumple | 1 |
| No verificable | 13 |
| No aplica | 13 |

Total de requisitos: 27.

## Hallazgos

Sin hallazgos abiertos.

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| LRITF:art.11.p.1 | Autorización para organizarse y operar como ITF | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LRITF:art.11.p.2 | Controles y medidas de operación de una ITF | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/contrato-pey-real.md:3` |
| LRITF:art.22.fr.I | Abrir o llevar cuentas de fondos de pago electrónico | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LRITF:art.22.fr.II | Transferencias internas de fondos entre clientes | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LRITF:art.22.fr.III | Transferencias de moneda o activos para abono en cuentas de fondos | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LRITF:art.22.fr.IV | Entregar dinero o activos contra redención de fondos | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LRITF:art.22.fr.V | Actualizar el registro de cuentas de fondos de pago electrónico | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LRITF:art.23.fr.I.inc.a | Valor monetario en un registro de fondos | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LRITF:art.23.fr.I.inc.b | Unidades de activos virtuales en el registro | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LRITF:art.23.fr.II | Obligación de pago del emisor de fondos | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LRITF:art.23.fr.III | Emisión de fondos contra recepción | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LRITF:art.23.fr.IV | Fondos aceptados por un tercero | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LRITF:art.26 | Operaciones de la IFPE sujetas a reglas de Banxico | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/contrato-pey-real.md:3` |
| LRITF:art.48.p.2 | Regulación conjunta de seguridad aplicable a IFPE | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/contrato-pey-real.md:3` |
| LRITF:art.54.p.1 | Contratación de prestadores por una ITF conforme a disposiciones | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| LRITF:art.56.p.1 | Canales electrónicos y autenticación de clientes de ITF | Indirecto (proveedor) | No verificable | `apps/demo/e2e/payment.spec.ts:314` «shows no sentinel value on success or error»; `packages/pagaqr/src/adapters/config/index.ts:69`; `docs/runbooks/desplegar-la-demo.md:30`; `docs/residuos-de-auditoria.md:137`; `docs/compliance/responsabilidad-compartida.md:64` |
| LRITF:art.56.p.2 | Condiciones conjuntas de uso de medios electrónicos | Indirecto (proveedor) | No verificable | `docs/architecture.md:164`; `SECURITY.md:35` |
| LRITF:art.58.p.1.fr.I | Prevención y detección de actos u operaciones ilícitas | Indirecto (proveedor) | No verificable | `packages/pagaqr/src/adapters/config/index.ts:69`; `docs/architecture.md:151` |
| LRITF:art.58.p.1.fr.II.inc.a | Reportes de operaciones de clientes y entre ITF | Indirecto (proveedor) | No verificable | `docs/architecture.md:274`; `SECURITY.md:35` |
| LRITF:art.58.p.1.fr.II.inc.b | Reportes de actos inusuales de directivos, empleados o apoderados | Indirecto (proveedor) | No verificable | `SECURITY.md:35` |
| LRITF:art.73.p.1 | Confidencialidad de operaciones y entrega a sujetos autorizados | Indirecto (proveedor) | No verificable | `apps/demo/e2e/payment.spec.ts:314` «shows no sentinel value on success or error»; `apps/demo/test/postgres/payment-routes.test.ts:282` «hides the timeline from another buyer just like an unknown order»; `SECURITY.md:35`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `docs/residuos-de-auditoria.md:219` |
| LRITF:art.76.fr.I | Estándares de interfaces para datos financieros abiertos | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/contrato-pey-real.md:3` |
| LRITF:art.76.fr.II | Estándares de interfaces para datos agregados | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/contrato-pey-real.md:3` |
| LRITF:art.76.fr.III | Estándares y consentimiento expreso para datos transaccionales | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/architecture.md:164` |
| LRITF:art.124.fr.I | Operaciones reservadas sin autorización | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LRITF:art.124.fr.II | Operaciones no autorizadas de ITF con activos virtuales | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LRITF:art.129 | Evitar ostentarse públicamente como ITF sin autorización | Aplica (pagaqr) | Cumple | `README.md:12`; `SECURITY.md:35`; `packages/mcp/README.md:1` |
