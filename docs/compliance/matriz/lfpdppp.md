# Ley Federal de Protección de Datos Personales en Posesión de los Particulares DOF 2025-03-20, última reforma 2025-11-14

> Registro de requisitos para Ley Federal de Protección de Datos Personales en Posesión de los Particulares.
>
> **Última actualización** · 2026-12-04 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · Ley Federal de Protección de Datos Personales en Posesión de los Particulares, DOF 2025-03-20, última reforma 2025-11-14.
- **Fuente** · LFPDPPP_texto-vigente.pdf.
- **SHA-256** · `04d67464e1efc0472040e2ff8012ced52c73ff4fc3573c8e2d3477fd976359c6`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Habilita | 15 |
| Habilita en parte | 34 |
| No habilita | 2 |
| No verificable | 12 |
| No aplica | 15 |

Total de requisitos: 78.

## Hallazgos

| Requisito | Resultado |
| --- | --- |
| LFPDPPP-2025:art.2.fr.III | Habilita en parte |
| LFPDPPP-2025:art.7.p.2 | Habilita en parte |
| LFPDPPP-2025:art.7.p.4 | Habilita en parte |
| LFPDPPP-2025:art.7.p.5 | Habilita en parte |
| LFPDPPP-2025:art.7.p.6 | Habilita en parte |
| LFPDPPP-2025:art.9.fr.IV | Habilita en parte |
| LFPDPPP-2025:art.10.p.1 | Habilita en parte |
| LFPDPPP-2025:art.10.p.2 | Habilita en parte |
| LFPDPPP-2025:art.10.p.3 | No habilita |
| LFPDPPP-2025:art.11 | Habilita en parte |
| LFPDPPP-2025:art.12 | Habilita en parte |
| LFPDPPP-2025:art.15.fr.IV | Habilita en parte |
| LFPDPPP-2025:art.15.fr.V | Habilita en parte |
| LFPDPPP-2025:art.15.fr.VI | Habilita en parte |
| LFPDPPP-2025:art.18.p.1 | Habilita en parte |
| LFPDPPP-2025:art.18.p.2 | Habilita en parte |
| LFPDPPP-2025:art.19 | Habilita en parte |
| LFPDPPP-2025:art.21 | Habilita en parte |
| LFPDPPP-2025:art.23 | Habilita en parte |
| LFPDPPP-2025:art.24.p.1 | Habilita en parte |
| LFPDPPP-2025:art.24.p.2 | Habilita en parte |
| LFPDPPP-2025:art.24.p.3 | No habilita |
| LFPDPPP-2025:art.25.fr.I | Habilita en parte |
| LFPDPPP-2025:art.25.fr.II | Habilita en parte |
| LFPDPPP-2025:art.26.fr.I | Habilita en parte |
| LFPDPPP-2025:art.26.fr.II | Habilita en parte |
| LFPDPPP-2025:art.58.fr.I | Habilita en parte |
| LFPDPPP-2025:art.58.fr.II | Habilita en parte |
| LFPDPPP-2025:art.58.fr.IV | Habilita en parte |
| LFPDPPP-2025:art.58.fr.IX | Habilita en parte |
| LFPDPPP-2025:art.58.fr.VI | Habilita en parte |
| LFPDPPP-2025:art.58.fr.XI | Habilita en parte |
| LFPDPPP-2025:art.58.fr.XIII | Habilita en parte |
| LFPDPPP-2025:art.58.fr.XIX | Habilita en parte |
| LFPDPPP-2025:art.58.fr.XVI | Habilita en parte |
| LFPDPPP-2025:art.58.fr.XVII | Habilita en parte |

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| LFPDPPP-2025:art.2.fr.III | Identificación y conservación exclusiva durante el bloqueo | Indirecto (tienda) | Habilita en parte | `packages/postgres/test/integration/timeline.test.ts:83` «stores and returns only the closed set of timeline fields»; `docs/architecture.md:274` |
| LFPDPPP-2025:art.2.fr.V | Dato relativo a persona identificada o identificable | Indirecto (tienda) | Habilita | `packages/pagaqr/src/app/create-pagaqr.ts:69`; `packages/postgres/README.md:102`; `docs/compliance/inventario-de-datos.md:3`; `docs/compliance/inventario-de-datos.md:30` |
| LFPDPPP-2025:art.2.fr.XII | Encargo por cuenta del responsable | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| LFPDPPP-2025:art.2.fr.XVII | Calificación de un tercero receptor | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/runbooks/aviso-privacidad-captura-pey.md:10` |
| LFPDPPP-2025:art.2.fr.XX | Transferencia diferenciada de remisión | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| LFPDPPP-2025:art.5 | Principios del tratamiento | Indirecto (tienda) | Habilita | `packages/postgres/test/integration/timeline.test.ts:83` «stores and returns only the closed set of timeline fields»; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:43`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `packages/checkout-react/src/checkout.tsx:138`; `apps/demo/test/postgres/order-repository.test.ts:93` «keeps the first availability of each privacy notice version by order» |
| LFPDPPP-2025:art.7.p.1 | Licitud por consentimiento o excepción | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:178`; `packages/checkout-react/src/checkout.tsx:196`; `docs/runbooks/aviso-privacidad-captura-pey.md:27`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `packages/checkout-react/src/checkout.tsx:138`; `apps/demo/test/postgres/order-repository.test.ts:93` «keeps the first availability of each privacy notice version by order» |
| LFPDPPP-2025:art.7.p.2 | Medio para manifestar consentimiento expreso | Indirecto (tienda) | Habilita en parte | `docs/runbooks/aviso-privacidad-captura-pey.md:27`; `docs/runbooks/campana-captura-pey.md:24`; `docs/runbooks/campana-captura-pey.md:51`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41` |
| LFPDPPP-2025:art.7.p.3 | Condición del consentimiento tácito | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:405`; `docs/compliance/privacidad-del-checkout.md:43`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `packages/checkout-react/src/checkout.tsx:138`; `apps/demo/test/postgres/order-repository.test.ts:93` «keeps the first availability of each privacy notice version by order» |
| LFPDPPP-2025:art.7.p.4 | Procedencia del consentimiento tácito según el supuesto | Indirecto (tienda) | Habilita en parte | `packages/checkout-react/src/checkout.tsx:405`; `docs/runbooks/aviso-privacidad-captura-pey.md:27`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41` |
| LFPDPPP-2025:art.7.p.5 | Consentimiento expreso cuando aplica a datos patrimoniales o financieros | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:164`; `docs/runbooks/aviso-privacidad-captura-pey.md:27`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41` |
| LFPDPPP-2025:art.7.p.6 | Revocación y medio establecido en el aviso | Indirecto (tienda) | Habilita en parte | `docs/runbooks/aviso-privacidad-captura-pey.md:27`; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:65` |
| LFPDPPP-2025:art.9.fr.IV | Necesidad en una relación jurídica | Indirecto (tienda) | Habilita en parte | `apps/demo/test/postgres/payment-routes.test.ts:160` «hands the notice to the SDK with its exact bytes»; `docs/architecture.md:164`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41` |
| LFPDPPP-2025:art.10.p.1 | Calidad, exactitud y actualización | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:191`; `docs/architecture.md:229`; `docs/compliance/privacidad-del-checkout.md:65` |
| LFPDPPP-2025:art.10.p.2 | Supresión después de la finalidad, el bloqueo y la conservación aplicable | Indirecto (tienda) | Habilita en parte | `packages/postgres/src/route-stores.ts:106`; `docs/runbooks/campana-captura-pey.md:173`; `docs/architecture.md:274` |
| LFPDPPP-2025:art.10.p.3 | Plazo específico para datos de incumplimiento contractual | Indirecto (tienda) | No habilita | `packages/postgres/README.md:95`; `docs/architecture.md:274` |
| LFPDPPP-2025:art.11 | Finalidad limitada y nuevo consentimiento para cambio de finalidad | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:164`; `docs/runbooks/aviso-privacidad-captura-pey.md:10`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41` |
| LFPDPPP-2025:art.12 | Necesidad, adecuación y relevancia de los datos | Indirecto (tienda) | Habilita en parte | `packages/pagaqr/src/app/create-pagaqr.ts:69`; `packages/postgres/test/integration/timeline.test.ts:83` «stores and returns only the closed set of timeline fields»; `docs/architecture.md:274` |
| LFPDPPP-2025:art.14 | Aviso previo sobre existencia y características del tratamiento | Indirecto (tienda) | Habilita | `packages/checkout-react/test/unit/channel-choice.test.tsx:160` «shows the store privacy notice before accepting a phone number»; `packages/checkout-react/test/unit/channel-choice.test.tsx:184` «keeps the QR option and never links a foreign privacy URL»; `docs/compliance/privacidad-del-checkout.md:43`; `packages/checkout-react/src/checkout.tsx:195` |
| LFPDPPP-2025:art.15.fr.I | Identidad y domicilio del responsable | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:405`; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `packages/checkout-react/src/checkout.tsx:138`; `apps/demo/test/postgres/order-repository.test.ts:93` «keeps the first availability of each privacy notice version by order» |
| LFPDPPP-2025:art.15.fr.II | Datos tratados e identificación de los sensibles | Indirecto (tienda) | Habilita | `packages/postgres/test/integration/timeline.test.ts:83` «stores and returns only the closed set of timeline fields»; `docs/runbooks/aviso-privacidad-captura-pey.md:10`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `packages/checkout-react/src/checkout.tsx:138`; `apps/demo/test/postgres/order-repository.test.ts:93` «keeps the first availability of each privacy notice version by order» |
| LFPDPPP-2025:art.15.fr.III | Finalidades distinguidas según consentimiento | Indirecto (tienda) | Habilita | `packages/checkout-react/test/unit/channel-choice.test.tsx:160` «shows the store privacy notice before accepting a phone number»; `packages/checkout-react/test/unit/channel-choice.test.tsx:184` «keeps the QR option and never links a foreign privacy URL»; `docs/compliance/privacidad-del-checkout.md:25`; `docs/compliance/privacidad-del-checkout.md:43` |
| LFPDPPP-2025:art.15.fr.IV | Opciones y medios para limitar uso y divulgación | Indirecto (tienda) | Habilita en parte | `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/runbooks/aviso-privacidad-captura-pey.md:27`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41` |
| LFPDPPP-2025:art.15.fr.V | Mecanismos ARCO, revocación y contacto | Indirecto (tienda) | Habilita en parte | `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/architecture.md:274`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41` |
| LFPDPPP-2025:art.15.fr.VI | Forma y medio para informar cambios del aviso | Indirecto (tienda) | Habilita en parte | `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:10`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41` |
| LFPDPPP-2025:art.16.fr.II | Aviso simplificado electrónico y sitio del integral | Indirecto (tienda) | Habilita | `packages/checkout-react/test/unit/channel-choice.test.tsx:160` «shows the store privacy notice before accepting a phone number»; `packages/checkout-react/test/unit/channel-choice.test.tsx:184` «keeps the QR option and never links a foreign privacy URL»; `docs/compliance/privacidad-del-checkout.md:43`; `apps/demo/test/integration/order-page.test.ts:90` «identifies the project and the private rights channel in the demo privacy notices»; `apps/demo/src/pagaqr/privacy-notice.ts:1` |
| LFPDPPP-2025:art.18.p.1 | Medidas administrativas, técnicas y físicas | Indirecto (tienda) | Habilita en parte | `apps/demo/src/pagaqr/compose.ts:83`; `apps/demo/src/pagaqr/compose.ts:51`; `apps/demo/src/pagaqr/compose.ts:41`; `apps/demo/e2e/payment.spec.ts:313` «shows no sentinel value on success or error»; `apps/demo/test/postgres/payment-routes.test.ts:267` «hides the timeline from another buyer just like an unknown order»; `packages/postgres/src/roles.ts:21`; `docs/runbooks/desplegar-la-demo.md:30`; `docs/compliance/medidas-de-seguridad.md:1` |
| LFPDPPP-2025:art.18.p.2 | Comparabilidad y selección de medidas por riesgo | Indirecto (tienda) | Habilita en parte | `SECURITY.md:35`; `docs/architecture.md:151`; `docs/residuos-de-auditoria.md:11`; `docs/compliance/medidas-de-seguridad.md:1` |
| LFPDPPP-2025:art.19 | Notificación inmediata al titular ante afectación significativa | Indirecto (tienda) | Habilita en parte | `packages/postgres/README.md:95`; `docs/runbooks/cobro-real-demo.md:60`; `docs/compliance/privacidad-del-checkout.md:98` |
| LFPDPPP-2025:art.20 | Confidencialidad en el tratamiento y tras su término | Indirecto (tienda) | Habilita | `apps/demo/e2e/payment.spec.ts:313` «shows no sentinel value on success or error»; `packages/mcp/test/local-terminal.test.ts:130` «requires Git to exclude the secret path and rejects a tracked file»; `docs/architecture.md:274`; `docs/env-reference.md:25`; `docs/compliance/medidas-de-seguridad.md:1`; `packages/postgres/src/roles.ts:14`; `packages/pagaqr/test/unit/logger.test.ts:75` «never writes a trap value»; `packages/pagaqr/src/app/create-pagaqr.ts:69` |
| LFPDPPP-2025:art.21 | Ejercicio independiente y sin dilación de ARCO | Indirecto (tienda) | Habilita en parte | `apps/demo/test/postgres/payment-routes.test.ts:267` «hides the timeline from another buyer just like an unknown order»; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:65` |
| LFPDPPP-2025:art.22 | Acceso a datos y a condiciones de tratamiento | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:267` «hides the timeline from another buyer just like an unknown order»; `docs/architecture.md:274`; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:65`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/test/integration/fetch-routes.test.ts:178` «keeps unauthorized orders indistinguishable from missing orders»; `docs/compliance/privacidad-del-checkout.md:118` |
| LFPDPPP-2025:art.23 | Rectificación de datos inexactos o incompletos | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:229`; `docs/architecture.md:274`; `docs/compliance/privacidad-del-checkout.md:65` |
| LFPDPPP-2025:art.24.p.1 | Solicitud de cancelación en sistemas y expedientes | Indirecto (tienda) | Habilita en parte | `docs/runbooks/campana-captura-pey.md:173`; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:65` |
| LFPDPPP-2025:art.24.p.2 | Bloqueo previo y supresión | Indirecto (tienda) | Habilita en parte | `packages/postgres/src/route-stores.ts:106`; `docs/architecture.md:274`; `docs/runbooks/campana-captura-pey.md:173` |
| LFPDPPP-2025:art.24.p.3 | Plazo de bloqueo y aviso de cancelación | Indirecto (tienda) | No habilita | `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:67` |
| LFPDPPP-2025:art.24.p.4 | Avisar a terceros que conserven datos rectificados o cancelados | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| LFPDPPP-2025:art.25.fr.I | Excepción contractual a la cancelación | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:229`; `docs/architecture.md:274` |
| LFPDPPP-2025:art.25.fr.II | Excepción por disposición legal | Indirecto (tienda) | Habilita en parte | `packages/postgres/README.md:102`; `docs/architecture.md:274` |
| LFPDPPP-2025:art.25.fr.III | Excepción por actuaciones judiciales, fiscales, administrativas, delitos o sanciones | Indirecto (tienda) | No verificable | `packages/postgres/README.md:102`; `docs/compliance/privacidad-del-checkout.md:67` |
| LFPDPPP-2025:art.25.fr.IV | Excepción por intereses jurídicamente tutelados del titular | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPDPPP-2025:art.25.fr.V | Excepción por interés público | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPDPPP-2025:art.25.fr.VI | Excepción por obligación legalmente adquirida por el titular | Indirecto (tienda) | No verificable | `docs/architecture.md:229` |
| LFPDPPP-2025:art.25.fr.VII | Excepción médica y de servicios sanitarios | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPDPPP-2025:art.26.fr.I | Oposición por causa legítima y cese | Indirecto (tienda) | Habilita en parte | `packages/checkout-react/src/checkout.tsx:405`; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:65` |
| LFPDPPP-2025:art.26.fr.II | Oposición a tratamiento automatizado con efectos significativos | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:151`; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:65`; `docs/compliance/privacidad-del-checkout.md:118` |
| LFPDPPP-2025:art.35.p.1 | Entrega de aviso y finalidades al tercero receptor | Indirecto (tienda) | No verificable | `docs/architecture.md:164`; `SECURITY.md:35` |
| LFPDPPP-2025:art.35.p.2 | Cláusula de aceptación y obligaciones del tercero | Indirecto (tienda) | No verificable | `docs/runbooks/aviso-privacidad-captura-pey.md:10`; `docs/runbooks/desplegar-la-demo.md:30` |
| LFPDPPP-2025:art.36.fr.I | Transferencia prevista en ley o tratado | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPDPPP-2025:art.36.fr.II | Transferencia necesaria para atención médica | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPDPPP-2025:art.36.fr.III | Transferencia intragrupo con procesos comunes | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPDPPP-2025:art.36.fr.IV | Transferencia necesaria por contrato en interés del titular | Indirecto (tienda) | No verificable | `docs/architecture.md:164`; `SECURITY.md:35` |
| LFPDPPP-2025:art.36.fr.V | Transferencia ligada a interés público o justicia | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPDPPP-2025:art.36.fr.VI | Transferencia para un derecho en proceso judicial | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPDPPP-2025:art.36.fr.VII | Transferencia necesaria para mantener o cumplir relación jurídica | Indirecto (tienda) | No verificable | `docs/architecture.md:164`; `SECURITY.md:35` |
| LFPDPPP-2025:art.58.fr.I | Atención justificada de solicitudes ARCO | Indirecto (tienda) | Habilita en parte | `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:65` |
| LFPDPPP-2025:art.58.fr.II | Diligencia en la sustanciación ARCO | Indirecto (tienda) | Habilita en parte | `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:67`; `docs/compliance/privacidad-del-checkout.md:65` |
| LFPDPPP-2025:art.58.fr.III | Respuesta veraz sobre existencia de datos | Indirecto (tienda) | Habilita | `docs/architecture.md:274`; `docs/compliance/privacidad-del-checkout.md:67`; `docs/compliance/privacidad-del-checkout.md:65`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/migrations/009_notice_receipts.sql:2`; `docs/compliance/privacidad-del-checkout.md:118` |
| LFPDPPP-2025:art.58.fr.IV | Observancia de principios del tratamiento | Indirecto (tienda) | Habilita en parte | `packages/postgres/test/integration/timeline.test.ts:83` «stores and returns only the closed set of timeline fields»; `docs/runbooks/aviso-privacidad-captura-pey.md:10`; `docs/compliance/medidas-de-seguridad.md:1` |
| LFPDPPP-2025:art.58.fr.IX | Cambio de finalidad sujeto a requisitos del aviso | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:164`; `docs/runbooks/aviso-privacidad-captura-pey.md:10`; `docs/compliance/medidas-de-seguridad.md:1` |
| LFPDPPP-2025:art.58.fr.V | Integridad de los elementos mínimos del aviso | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:405`; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `packages/checkout-react/src/checkout.tsx:138`; `apps/demo/test/postgres/order-repository.test.ts:93` «keeps the first availability of each privacy notice version by order» |
| LFPDPPP-2025:art.58.fr.VI | Exactitud y rectificación o cancelación procedente | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:229`; `docs/architecture.md:274`; `docs/compliance/privacidad-del-checkout.md:65` |
| LFPDPPP-2025:art.58.fr.VII | Cumplimiento de un apercibimiento de autoridad | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPDPPP-2025:art.58.fr.VIII | Preservación de la confidencialidad | Indirecto (tienda) | Habilita | `apps/demo/e2e/payment.spec.ts:313` «shows no sentinel value on success or error»; `apps/demo/test/postgres/payment-routes.test.ts:267` «hides the timeline from another buyer just like an unknown order»; `docs/env-reference.md:25`; `docs/compliance/medidas-de-seguridad.md:1`; `packages/postgres/src/roles.ts:14`; `packages/pagaqr/test/unit/logger.test.ts:75` «never writes a trap value»; `packages/pagaqr/src/app/create-pagaqr.ts:69` |
| LFPDPPP-2025:art.58.fr.X | Comunicar al tercero el aviso aplicable | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/runbooks/aviso-privacidad-captura-pey.md:5` |
| LFPDPPP-2025:art.58.fr.XI | Seguridad de bases, locales, sistemas y equipos | Indirecto (tienda) | Habilita en parte | `packages/postgres/test/integration/migrations.test.ts:128` «keeps the order timeline insert-only for the application role»; `packages/postgres/src/roles.ts:21`; `docs/runbooks/desplegar-la-demo.md:30`; `docs/compliance/medidas-de-seguridad.md:1` |
| LFPDPPP-2025:art.58.fr.XII | Transferencia o cesión dentro de supuestos permitidos | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| LFPDPPP-2025:art.58.fr.XIII | Consentimiento expreso cuando sea exigible | Indirecto (tienda) | Habilita en parte | `packages/checkout-react/src/checkout.tsx:405`; `docs/runbooks/aviso-privacidad-captura-pey.md:27`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41` |
| LFPDPPP-2025:art.58.fr.XIV | No obstrucción de actos de verificación | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPDPPP-2025:art.58.fr.XIX | Demás obligaciones del responsable | Indirecto (tienda) | Habilita en parte | `SECURITY.md:35`; `docs/compliance/responsabilidad-compartida.md:15`; `docs/compliance/responsabilidad-compartida.md:1`; `docs/compliance/responsabilidad-compartida.md:85` |
| LFPDPPP-2025:art.58.fr.XV | Obtención leal de los datos | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:196`; `docs/runbooks/aviso-privacidad-captura-pey.md:10`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `packages/checkout-react/src/checkout.tsx:138`; `apps/demo/test/postgres/order-repository.test.ts:93` «keeps the first availability of each privacy notice version by order» |
| LFPDPPP-2025:art.58.fr.XVI | Cese de uso ilegítimo tras requerimiento | Indirecto (tienda) | Habilita en parte | `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:67`; `docs/compliance/privacidad-del-checkout.md:65` |
| LFPDPPP-2025:art.58.fr.XVII | Ejercicio efectivo de los derechos ARCO | Indirecto (tienda) | Habilita en parte | `apps/demo/test/postgres/payment-routes.test.ts:267` «hides the timeline from another buyer just like an unknown order»; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:65` |
| LFPDPPP-2025:art.58.fr.XVIII | Bases de datos personales sensibles bajo el supuesto del art. 8 | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPDPPP-2025:art.59.fr.I | Apercibimiento ARCO por la Secretaría | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPDPPP-2025:art.59.fr.II | Tramo sancionador para fracciones II a VII | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPDPPP-2025:art.59.fr.III | Tramo sancionador para fracciones VIII a XVIII | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| LFPDPPP-2025:art.59.fr.IV | Reincidencia y agravación por información sensible | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
