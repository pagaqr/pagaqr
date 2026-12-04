# Código Fiscal de la Federación DOF 1981-12-31, última reforma 2026-04-09

> Registro de requisitos para Código Fiscal de la Federación.
>
> **Última actualización** · 2026-12-04 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · Código Fiscal de la Federación, DOF 1981-12-31, última reforma 2026-04-09.
- **Fuente** · cff.pdf.
- **SHA-256** · `be7427b20d3552775ab42018f8f87578078770095bf8cf46322c25e36ee3aa7d`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Habilita | 5 |
| Habilita en parte | 2 |
| No verificable | 5 |
| No aplica | 2 |

Total de requisitos: 14.

## Hallazgos

| Requisito | Resultado |
| --- | --- |
| CFF:art.29.fr.V | Habilita en parte |
| CFF:art.29.p.egresos | Habilita en parte |

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| CFF:art.28.fr.III | Contabilidad electrónica y documentación de sus asientos | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:240` «shows one payment and delivery in the buyer timeline»; `docs/architecture.md:274`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/consumo-pagos-y-contabilidad.md:66`; `packages/postgres/src/order-evidence.ts:52`; `docs/compliance/consumo-pagos-y-contabilidad.md:86` |
| CFF:art.29.fr.I | e.firma vigente e inscripción/obligaciones del emisor | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CFF:art.29.fr.II | Tramitar y custodiar certificado de sello digital | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CFF:art.29.fr.III | Requisitos y complementos del comprobante fiscal | Indirecto (tienda) | Habilita | `docs/architecture.md:274`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/consumo-pagos-y-contabilidad.md:66`; `packages/postgres/src/order-evidence.ts:52`; `apps/demo/src/store/postgres-orders.ts:43`; `docs/compliance/consumo-pagos-y-contabilidad.md:86` |
| CFF:art.29.fr.IV.inc.a | Remisión y validación de requisitos por SAT o PAC | Indirecto (tienda) | No verificable | `docs/runbooks/cobro-real-demo.md:33` |
| CFF:art.29.fr.IV.inc.b | Asignación del folio fiscal | Indirecto (tienda) | No verificable | `docs/runbooks/cobro-real-demo.md:33` |
| CFF:art.29.fr.IV.inc.c | Incorporación del sello fiscal | Indirecto (tienda) | No verificable | `packages/postgres/README.md:102` |
| CFF:art.29.fr.V | Poner a disposición el XML timbrado y representación impresa cuando proceda | Indirecto (tienda) | Habilita en parte | `apps/demo/test/postgres/payment-routes.test.ts:271` «hides the timeline from another buyer just like an unknown order»; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/consumo-pagos-y-contabilidad.md:66` |
| CFF:art.29.fr.VI | Especificaciones informáticas del SAT | Indirecto (tienda) | No verificable | `docs/runbooks/cobro-real-demo.md:33` |
| CFF:art.29.p.1 | Expedir CFDI cuando lo exige la legislación fiscal | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:240` «shows one payment and delivery in the buyer timeline»; `docs/architecture.md:274`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/consumo-pagos-y-contabilidad.md:66`; `packages/postgres/src/order-evidence.ts:52`; `apps/demo/src/store/postgres-orders.ts:43`; `docs/compliance/consumo-pagos-y-contabilidad.md:86` |
| CFF:art.29.p.egresos | Comprobante fiscal de devolución, descuento o bonificación cuando aplica | Indirecto (tienda) | Habilita en parte | `packages/postgres/README.md:95`; `docs/runbooks/cobro-real-demo.md:60`; `docs/compliance/consumo-pagos-y-contabilidad.md:66` |
| CFF:art.30.p.1 | Conservación y disponibilidad de contabilidad y documentos | Indirecto (tienda) | Habilita | `packages/postgres/src/roles.ts:21`; `packages/postgres/README.md:102`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/consumo-pagos-y-contabilidad.md:66`; `packages/postgres/src/order-evidence.ts:52`; `docs/compliance/consumo-pagos-y-contabilidad.md:86` |
| CFF:art.30.p.2 | Plazo general y cómputo de conservación | Indirecto (tienda) | Habilita | `packages/postgres/README.md:102`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/controles-de-la-demo.md:81`; `docs/compliance/inventario-de-datos.md:79`; `packages/postgres/test/integration/payment-notice.test.ts:342` «exports the original receipt before settlement and preserves it through redelivery» |
| CFF:art.30.p.efectos | Cómputo según último ejercicio con efectos o conclusión de recurso | Indirecto (tienda) | No verificable | `packages/postgres/README.md:102`; `docs/compliance/consumo-pagos-y-contabilidad.md:86` |
