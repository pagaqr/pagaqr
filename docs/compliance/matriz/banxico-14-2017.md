# Circular 14/2017 de Banxico, Reglas del SPEI DOF 2017-07-04, compilado hasta 9/2026 DOF 2026-06-17

> Registro de requisitos para Circular 14/2017 de Banxico, Reglas del SPEI.
>
> **Última actualización** · 2026-12-04 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · Circular 14/2017 de Banxico, Reglas del SPEI, DOF 2017-07-04, compilado hasta 9/2026 DOF 2026-06-17.
- **Fuente** · circular-14-2017-compilada.pdf.
- **SHA-256** · `dfef22fc08edc4f5ccd2ec2c653deae5ae105301473d11783b63d068c907eeb0`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Habilita | 2 |
| Habilita en parte | 1 |
| No verificable | 30 |
| No aplica | 8 |

Total de requisitos: 41.

## Hallazgos

| Requisito | Resultado |
| --- | --- |
| BANXICO-14-2017:regla.2a.fr.XV | Habilita en parte |

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| BANXICO-14-2017:regla.2a.fr.IX | Clave de Rastreo de la orden de transferencia | Indirecto (tienda) | No verificable | `packages/postgres/migrations/001_initial.sql:22`; `docs/architecture.md:274`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `docs/residuos-de-auditoria.md:212` |
| BANXICO-14-2017:regla.2a.fr.XV | Comprobante Electrónico de Pago del SPEI | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:274`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/consumo-pagos-y-contabilidad.md:32` |
| BANXICO-14-2017:regla.2a.fr.XXX-bis | Mensaje de Cobro procesado según el esquema CoDi | Indirecto (tienda) | Habilita | `packages/pagaqr/src/adapters/pey/index.ts:178`; `packages/pagaqr/src/adapters/fetch/routes.ts:223`; `docs/architecture.md:151`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `packages/pagaqr/src/adapters/fetch/routes.ts:68`; `packages/pagaqr/test/integration/pey-charges.test.ts:18` «creates a QR charge with the exact amount literal» |
| BANXICO-14-2017:regla.9a-bis.fr.I | Participante que elige habilitar generación a titulares | Indirecto (banco) | No verificable | `packages/pagaqr/src/adapters/pey/index.ts:178`; `SECURITY.md:35` |
| BANXICO-14-2017:regla.9a-bis.fr.III.inc.b | Certificar software de generación del participante | Indirecto (banco) | No verificable | `packages/pagaqr/src/adapters/pey/index.ts:178`; `docs/architecture.md:151` |
| BANXICO-14-2017:regla.9a-bis.fr.III.inc.d | Uso de programas generadores registrados y certificados | Indirecto (banco) | No verificable | `packages/pagaqr/src/adapters/pey/index.ts:178`; `packages/pagaqr/src/adapters/fetch/routes.ts:223`; `docs/architecture.md:151`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `docs/residuos-de-auditoria.md:213` |
| BANXICO-14-2017:regla.9a-bis.fr.III.inc.e | Notificaciones del Administrador al participante para mostrar estados | Indirecto (banco) | No verificable | `apps/demo/test/postgres/payment-routes.test.ts:164` «hands the notice to the SDK with its exact bytes»; `docs/architecture.md:164` |
| BANXICO-14-2017:regla.9a-bis.fr.IV.inc.c.num.1 | Incluir monto en el mensaje de cobro | Indirecto (banco) | No verificable | `packages/pagaqr/src/adapters/pey/index.ts:178`; `docs/architecture.md:71`; `docs/architecture.md:151`; `docs/residuos-de-auditoria.md:125`; `docs/compliance/responsabilidad-compartida.md:64` |
| BANXICO-14-2017:regla.9a-bis.fr.IV.inc.c.num.2 | Incluir concepto de pago | Indirecto (banco) | Habilita | `packages/pagaqr/src/adapters/pey/index.ts:152`; `docs/architecture.md:151`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `packages/pagaqr/src/adapters/pey/index.ts:154` |
| BANXICO-14-2017:regla.9a-bis.fr.IV.inc.c.num.3 | Incluir referencia numérica | Indirecto (banco) | No verificable | `packages/pagaqr/src/adapters/pey/index.ts:152`; `docs/architecture.md:151`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `docs/residuos-de-auditoria.md:214` |
| BANXICO-14-2017:regla.9a-bis.fr.IV.inc.c.num.4 | Incluir tiempo de vigencia | Indirecto (banco) | No verificable | `packages/pagaqr/src/adapters/pey/index.ts:178`; `docs/architecture.md:151`; `docs/runbooks/cobro-real-demo.md:23`; `docs/residuos-de-auditoria.md:126`; `docs/compliance/responsabilidad-compartida.md:64` |
| BANXICO-14-2017:regla.9a-bis.fr.IV.inc.e | Cambiar estado a vencido cuando vence sin aceptación | Indirecto (banco) | No verificable | `apps/demo/test/postgres/payment-routes.test.ts:319` «shows a late payment as an incident without confirming or delivering»; `docs/architecture.md:151`; `docs/architecture.md:191`; `docs/residuos-de-auditoria.md:127`; `docs/compliance/responsabilidad-compartida.md:64` |
| BANXICO-14-2017:regla.9a-bis.fr.V.inc.c.num.1 | Logotipo CoDi en pantalla bancaria | Indirecto (banco) | No verificable | `docs/runbooks/cobro-real-demo.md:23`; `SECURITY.md:35` |
| BANXICO-14-2017:regla.9a-bis.fr.V.inc.c.num.2 | Folio CoDi en pantalla bancaria | Indirecto (banco) | No verificable | `docs/architecture.md:274`; `docs/runbooks/cobro-real-demo.md:33` |
| BANXICO-14-2017:regla.9a-bis.fr.V.inc.c.num.3 | Identidad del beneficiario de la orden en app bancaria | Indirecto (banco) | No verificable | `packages/pagaqr/src/adapters/config/index.ts:69`; `docs/runbooks/cobro-real-demo.md:23` |
| BANXICO-14-2017:regla.9a-bis.fr.V.inc.c.num.4 | Monto equivalente al mensaje en la solicitud bancaria | Indirecto (banco) | No verificable | `packages/checkout-react/src/checkout.tsx:405`; `docs/architecture.md:71`; `docs/runbooks/cobro-real-demo.md:23`; `docs/residuos-de-auditoria.md:128`; `docs/compliance/responsabilidad-compartida.md:64` |
| BANXICO-14-2017:regla.9a-bis.fr.V.inc.c.num.5 | Concepto de pago en pantalla bancaria | Indirecto (banco) | No verificable | `packages/pagaqr/src/adapters/pey/index.ts:178`; `docs/runbooks/cobro-real-demo.md:23` |
| BANXICO-14-2017:regla.9a-bis.fr.V.inc.c.num.6 | Referencia numérica en pantalla bancaria | Indirecto (banco) | No verificable | `packages/pagaqr/src/adapters/pey/index.ts:178`; `docs/runbooks/cobro-real-demo.md:23` |
| BANXICO-14-2017:regla.9a-bis.fr.V.inc.c.num.7.i | Fecha y hora de vigencia si se incluyeron | Indirecto (banco) | No verificable | `docs/runbooks/cobro-real-demo.md:23`; `docs/architecture.md:151` |
| BANXICO-14-2017:regla.9a-bis.fr.V.inc.c.num.7.ii | Nombre Beneficiario 2 cuando fue incluido | Indirecto (banco) | No verificable | `packages/checkout-react/src/checkout.tsx:405`; `SECURITY.md:35` |
| BANXICO-14-2017:regla.9a-bis.fr.V.inc.d.num.1 | Aceptar mensaje y generar solicitud desde app bancaria | Indirecto (banco) | No verificable | `docs/runbooks/cobro-real-demo.md:23`; `SECURITY.md:35` |
| BANXICO-14-2017:regla.9a-bis.fr.V.inc.d.num.2 | Rechazar y evitar el procesamiento desde app bancaria | Indirecto (banco) | No verificable | `docs/runbooks/cobro-real-demo.md:23`; `docs/architecture.md:191` |
| BANXICO-14-2017:regla.9a-bis.fr.V.inc.d.num.3 | Posponer antes de vencer desde app bancaria | Indirecto (banco) | No verificable | `docs/runbooks/cobro-real-demo.md:23`; `docs/architecture.md:151` |
| BANXICO-14-2017:regla.9a-bis.fr.V.inc.h | Reporte de solicitud de internet no reconocida | Indirecto (banco) | No verificable | `docs/architecture.md:151`; `docs/runbooks/cobro-real-demo.md:60`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `docs/residuos-de-auditoria.md:215` |
| BANXICO-14-2017:regla.9a-bis.fr.V.inc.i | Reporte de monto mayor al pactado | Indirecto (banco) | No verificable | `apps/demo/test/postgres/payment-routes.test.ts:319` «shows a late payment as an incident without confirming or delivering»; `docs/architecture.md:71`; `docs/runbooks/cobro-real-demo.md:60`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `docs/residuos-de-auditoria.md:216` |
| BANXICO-14-2017:regla.58a.ap.C.inc.a | Instalación correcta de programas móviles del participante | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| BANXICO-14-2017:regla.58a.ap.C.inc.b | Almacenamiento cifrado en programa móvil del participante | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| BANXICO-14-2017:regla.58a.ap.C.inc.c | Cifrado de la comunicación del programa móvil | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| BANXICO-14-2017:regla.58a.ap.C.inc.d | Autenticación y sesiones del programa móvil | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| BANXICO-14-2017:regla.58a.ap.C.inc.e | Proceso formal de desarrollo del programa móvil | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| BANXICO-14-2017:regla.58a.ap.C.inc.f | Prevención de ejecución en sistemas móviles modificados | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| BANXICO-14-2017:regla.58a.ap.C.inc.g | Evaluación de la seguridad del programa móvil | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| BANXICO-14-2017:regla.58a.ap.C.inc.h | Verificación de integridad del programa móvil | No aplica (banco) | No aplica | Fuera del alcance evaluado. |
| BANXICO-14-2017:regla.85a.p.1 | Vínculo del participante para consultar estado o CEP | Indirecto (banco) | No verificable | `docs/runbooks/cobro-real-demo.md:33`; `SECURITY.md:35` |
| BANXICO-14-2017:regla.85a.p.2 | Disponibilidad de vínculo en cinco minutos y durante al menos tres meses | Indirecto (banco) | No verificable | `packages/postgres/README.md:102`; `docs/runbooks/cobro-real-demo.md:33` |
| BANXICO-14-2017:regla.85a.p.3.fr.I | Fecha de liquidación en el vínculo | Indirecto (banco) | No verificable | `docs/runbooks/cobro-real-demo.md:33` |
| BANXICO-14-2017:regla.85a.p.3.fr.II | Clave de Rastreo o referencia numérica en el vínculo | Indirecto (banco) | No verificable | `docs/architecture.md:274`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `docs/residuos-de-auditoria.md:217` |
| BANXICO-14-2017:regla.85a.p.3.fr.III | Identificación de participantes emisor y receptor | Indirecto (banco) | No verificable | `SECURITY.md:35`; `docs/runbooks/cobro-real-demo.md:33` |
| BANXICO-14-2017:regla.85a.p.3.fr.IV | Dato de cuenta del beneficiario en el vínculo | Indirecto (banco) | No verificable | `packages/pagaqr/src/adapters/config/index.ts:69`; `docs/architecture.md:274` |
| BANXICO-14-2017:regla.85a.p.3.fr.V | Monto liquidado en el vínculo | Indirecto (banco) | No verificable | `docs/architecture.md:71`; `docs/runbooks/cobro-real-demo.md:33`; `docs/compliance/consumo-pagos-y-contabilidad.md:32`; `docs/residuos-de-auditoria.md:218` |
| BANXICO-14-2017:trans.9-2026.segundo | Plazo para homologación de experiencia en canales móviles | Indirecto (banco) | No verificable | `SECURITY.md:35`; `docs/runbooks/cobro-real-demo.md:23` |
