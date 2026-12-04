# Reglamento de la LFPDPPP DOF 2011-12-21, referencia compatible con la ley de 2025

> Registro de requisitos para Reglamento de la LFPDPPP.
>
> **Última actualización** · 2026-12-04 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · Reglamento de la LFPDPPP, DOF 2011-12-21, referencia compatible con la ley de 2025.
- **Fuente** · Reglamento_LFPDPPP_2011.pdf.
- **SHA-256** · `cf0f417074e7375038e5e5ba6742e321aaf86db7cb76b83ced2775b88c28a5bb`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Habilita | 15 |
| Habilita en parte | 32 |
| No verificable | 31 |
| No aplica | 24 |

Total de requisitos: 102.

## Hallazgos

| Requisito | Resultado |
| --- | --- |
| RLFPDPPP-2011:art.29.fr.II | Habilita en parte |
| RLFPDPPP-2011:art.37 | Habilita en parte |
| RLFPDPPP-2011:art.38 | Habilita en parte |
| RLFPDPPP-2011:art.57 | Habilita en parte |
| RLFPDPPP-2011:art.59 | Habilita en parte |
| RLFPDPPP-2011:art.60.p.1.fr.I | Habilita en parte |
| RLFPDPPP-2011:art.60.p.1.fr.III | Habilita en parte |
| RLFPDPPP-2011:art.60.p.1.fr.IV | Habilita en parte |
| RLFPDPPP-2011:art.60.p.2.fr.I | Habilita en parte |
| RLFPDPPP-2011:art.60.p.2.fr.II | Habilita en parte |
| RLFPDPPP-2011:art.60.p.2.fr.IV | Habilita en parte |
| RLFPDPPP-2011:art.61.fr.I | Habilita en parte |
| RLFPDPPP-2011:art.61.fr.II | Habilita en parte |
| RLFPDPPP-2011:art.61.fr.III | Habilita en parte |
| RLFPDPPP-2011:art.61.fr.V | Habilita en parte |
| RLFPDPPP-2011:art.61.fr.VI | Habilita en parte |
| RLFPDPPP-2011:art.61.fr.VII | Habilita en parte |
| RLFPDPPP-2011:art.61.fr.VIII | Habilita en parte |
| RLFPDPPP-2011:art.62.fr.I | Habilita en parte |
| RLFPDPPP-2011:art.62.fr.II | Habilita en parte |
| RLFPDPPP-2011:art.62.fr.III | Habilita en parte |
| RLFPDPPP-2011:art.62.fr.IV | Habilita en parte |
| RLFPDPPP-2011:art.63.fr.I | Habilita en parte |
| RLFPDPPP-2011:art.63.fr.II | Habilita en parte |
| RLFPDPPP-2011:art.63.fr.IV | Habilita en parte |
| RLFPDPPP-2011:art.64 | Habilita en parte |
| RLFPDPPP-2011:art.65.fr.I | Habilita en parte |
| RLFPDPPP-2011:art.65.fr.III | Habilita en parte |
| RLFPDPPP-2011:art.65.fr.IV | Habilita en parte |
| RLFPDPPP-2011:art.65.fr.V | Habilita en parte |
| RLFPDPPP-2011:art.66 | Habilita en parte |
| RLFPDPPP-2011:art.69 | Habilita en parte |

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| RLFPDPPP-2011:art.23 | Comunicar existencia y características del tratamiento | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:405`; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `packages/checkout-react/test/unit/channel-choice.test.tsx:160` «shows the store privacy notice before accepting a phone number»; `packages/checkout-react/test/unit/channel-choice.test.tsx:184` «keeps the QR option and never links a foreign privacy URL»; `apps/demo/test/postgres/order-repository.test.ts:93` «keeps the first availability of each privacy notice version by order» |
| RLFPDPPP-2011:art.24 | Aviso sencillo y claro | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:405`; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `packages/checkout-react/test/unit/channel-choice.test.tsx:160` «shows the store privacy notice before accepting a phone number»; `packages/checkout-react/test/unit/channel-choice.test.tsx:184` «keeps the QR option and never links a foreign privacy URL» |
| RLFPDPPP-2011:art.25 | Difusión en formatos adecuados | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:405`; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `packages/checkout-react/src/checkout.tsx:138`; `apps/demo/test/postgres/order-repository.test.ts:93` «keeps the first availability of each privacy notice version by order» |
| RLFPDPPP-2011:art.26 | Elementos del aviso integral | Indirecto (tienda) | Habilita | `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:10`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `packages/checkout-react/src/checkout.tsx:138`; `apps/demo/test/postgres/order-repository.test.ts:93` «keeps the first availability of each privacy notice version by order» |
| RLFPDPPP-2011:art.27.fr.I | Identidad y domicilio en obtención directa | Indirecto (tienda) | Habilita | `packages/checkout-react/test/unit/channel-choice.test.tsx:160` «shows the store privacy notice before accepting a phone number»; `packages/checkout-react/test/unit/channel-choice.test.tsx:184` «keeps the QR option and never links a foreign privacy URL»; `docs/compliance/privacidad-del-checkout.md:48`; `apps/demo/test/integration/order-page.test.ts:90` «identifies the project and the private rights channel in the demo privacy notices»; `apps/demo/src/pagaqr/privacy-notice.ts:1` |
| RLFPDPPP-2011:art.27.fr.II | Finalidades en aviso de obtención directa | Indirecto (tienda) | Habilita | `packages/checkout-react/test/unit/channel-choice.test.tsx:160` «shows the store privacy notice before accepting a phone number»; `packages/checkout-react/test/unit/channel-choice.test.tsx:184` «keeps the QR option and never links a foreign privacy URL»; `docs/compliance/privacidad-del-checkout.md:48` |
| RLFPDPPP-2011:art.27.fr.III | Acceso al aviso integral | Indirecto (tienda) | Habilita | `packages/checkout-react/src/checkout.tsx:405`; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41`; `packages/checkout-react/test/unit/channel-choice.test.tsx:160` «shows the store privacy notice before accepting a phone number»; `packages/checkout-react/test/unit/channel-choice.test.tsx:184` «keeps the QR option and never links a foreign privacy URL» |
| RLFPDPPP-2011:art.28 | Formato impreso de espacio limitado | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.29.fr.I | Aviso en datos indirectos obtenidos mediante transferencia previamente consentida | Indirecto (tienda) | No verificable | `docs/architecture.md:164`; `SECURITY.md:35` |
| RLFPDPPP-2011:art.29.fr.II | Aviso antes de nueva finalidad con datos obtenidos indirectamente | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:164`; `docs/runbooks/aviso-privacidad-captura-pey.md:10`; `docs/compliance/privacidad-del-checkout.md:8`; `docs/compliance/privacidad-del-checkout.md:41` |
| RLFPDPPP-2011:art.30 | Separar finalidades necesarias de las secundarias | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/order-repository.test.ts:93` «keeps the first availability of each privacy notice version by order»; `docs/compliance/privacidad-del-checkout.md:25`; `packages/checkout-react/src/checkout.tsx:202`; `packages/checkout-react/test/unit/channel-choice.test.tsx:160` «shows the store privacy notice before accepting a phone number» |
| RLFPDPPP-2011:art.31 | Acreditar puesta a disposición del aviso | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/order-repository.test.ts:93` «keeps the first availability of each privacy notice version by order»; `apps/demo/src/app/pedido/[orderId]/page.tsx:25`; `packages/checkout-react/src/checkout.tsx:195`; `docs/compliance/privacidad-del-checkout.md:43`; `apps/demo/test/integration/order-page.test.ts:80` «makes the recorded privacy notice available before choosing a payment channel»; `packages/checkout-react/src/checkout.tsx:438` |
| RLFPDPPP-2011:art.32 | Comunicación compensatoria por imposibilidad o esfuerzo desproporcionado | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.33.fr.I | Identidad del solicitante de medida compensatoria | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.33.fr.II | Domicilio y contacto para notificaciones compensatorias | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.33.fr.III | Identificar el tratamiento sujeto a medida compensatoria | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.33.fr.IV | Justificar imposibilidad de aviso al titular | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.33.fr.V | Tipo y duración de la medida compensatoria | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.33.fr.VI | Texto propuesto de la medida compensatoria | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.33.fr.VII | Documentación complementaria de una medida compensatoria | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.34.fr.I | Número de titulares como criterio de autoridad | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.34.fr.II | Antigüedad de datos como criterio de autoridad | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.34.fr.III | Capacidad económica como criterio de autoridad | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.34.fr.IV | Ámbito territorial y sectorial como criterio de autoridad | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.34.fr.V | Medida propuesta como criterio de autoridad | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.35.fr.I | Diario nacional como canal compensatorio | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.35.fr.II | Diario local o medio especializado como canal compensatorio | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.35.fr.III | Sitio web como canal compensatorio | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.35.fr.IV | Hipervínculo en sitio de autoridad como canal compensatorio | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.35.fr.V | Carteles como canal compensatorio | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.35.fr.VI | Radio como canal compensatorio | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.35.fr.VII | Otro medio masivo como canal compensatorio | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.37 | Plazos de conservación necesarios y compatibles con otras obligaciones | Indirecto (tienda) | Habilita en parte | `packages/postgres/src/route-stores.ts:106`; `docs/architecture.md:274`; `docs/runbooks/campana-captura-pey.md:173` |
| RLFPDPPP-2011:art.38 | Procedimientos de conservación, bloqueo y supresión | Indirecto (tienda) | Habilita en parte | `packages/postgres/README.md:102`; `docs/runbooks/campana-captura-pey.md:173` |
| RLFPDPPP-2011:art.49 | Determinación del encargado por cuenta del responsable | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.50.fr.I | Encargado actúa solo bajo instrucciones | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.50.fr.II | Encargado evita finalidades distintas | Indirecto (proveedor) | No verificable | `docs/architecture.md:164`; `docs/runbooks/aviso-privacidad-captura-pey.md:10` |
| RLFPDPPP-2011:art.50.fr.III | Seguridad a cargo del encargado | Indirecto (proveedor) | No verificable | `docs/runbooks/campana-captura-pey.md:51`; `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.50.fr.IV | Confidencialidad del encargado | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/campana-captura-pey.md:26` |
| RLFPDPPP-2011:art.50.fr.V | Supresión al terminar el encargo | Indirecto (proveedor) | No verificable | `docs/runbooks/campana-captura-pey.md:173`; `docs/runbooks/campana-captura-pey.md:198` |
| RLFPDPPP-2011:art.50.fr.VI | Transferencia del encargado solo bajo excepción o instrucción aplicable | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.51 | Acreditar existencia, alcance y contenido del encargo | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.52.fr.I.inc.a | Política de privacidad del servicio cloud | Indirecto (proveedor) | No verificable | `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.52.fr.I.inc.b | Transparencia de subcontratación cloud | Indirecto (proveedor) | No verificable | `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.52.fr.I.inc.c | Sin cláusulas que permitan apropiación de la información | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.52.fr.I.inc.d | Confidencialidad de datos alojados | Indirecto (proveedor) | No verificable | `docs/runbooks/campana-captura-pey.md:26`; `docs/runbooks/campana-captura-pey.md:51` |
| RLFPDPPP-2011:art.52.fr.II.inc.a | Aviso de cambios de privacidad o del servicio cloud | Indirecto (proveedor) | No verificable | `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.52.fr.II.inc.b | Límites de tratamiento configurables por responsable | Indirecto (proveedor) | No verificable | `docs/runbooks/desplegar-la-demo.md:30`; `docs/runbooks/campana-captura-pey.md:51` |
| RLFPDPPP-2011:art.52.fr.II.inc.c | Medidas de seguridad adecuadas en la nube | Indirecto (proveedor) | No verificable | `docs/runbooks/desplegar-la-demo.md:30`; `docs/runbooks/campana-captura-pey.md:26` |
| RLFPDPPP-2011:art.52.fr.II.inc.d | Supresión al concluir y posibilidad de recuperación | Indirecto (proveedor) | No verificable | `docs/runbooks/campana-captura-pey.md:173`; `docs/runbooks/campana-captura-pey.md:198` |
| RLFPDPPP-2011:art.52.fr.II.inc.e | Prevención de acceso de no privilegiados y aviso de solicitud de autoridad | Indirecto (proveedor) | No verificable | `packages/postgres/src/roles.ts:21`; `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.53.fr.I | Responsabilidad del encargado que cambia finalidad | Indirecto (proveedor) | No verificable | `SECURITY.md:35` |
| RLFPDPPP-2011:art.53.fr.II | Responsabilidad del encargado que transfiere contrariando instrucciones | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.53.p.1 | Remisión sin consentimiento por sí misma | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.54.p.1 | Autorización de subcontratación | Indirecto (tienda) | No verificable | `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.54.p.2 | Formalización con el subencargado | Indirecto (proveedor) | No verificable | `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.55 | Subcontratación prevista o autorización posterior | Indirecto (proveedor) | No verificable | `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.57 | Medidas administrativas, técnicas y físicas durante el tratamiento | Indirecto (tienda) | Habilita en parte | `apps/demo/e2e/payment.spec.ts:313` «shows no sentinel value on success or error»; `packages/postgres/test/integration/migrations.test.ts:128` «keeps the order timeline insert-only for the application role»; `docs/runbooks/desplegar-la-demo.md:30`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.58 | Atenuación de sanción según recomendaciones de autoridad | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.59 | Asignación o contratación de la función de seguridad | Indirecto (tienda) | Habilita en parte | `docs/runbooks/desplegar-la-demo.md:10`; `docs/development/carriles.md:12`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.60.p.1.fr.I | Medidas según el riesgo por tipo de dato | Indirecto (tienda) | Habilita en parte | `packages/postgres/test/integration/timeline.test.ts:83` «stores and returns only the closed set of timeline fields»; `docs/architecture.md:274`; `docs/compliance/inventario-de-datos.md:3`; `docs/compliance/inventario-de-datos.md:30` |
| RLFPDPPP-2011:art.60.p.1.fr.II | Medidas según sensibilidad de los datos | Indirecto (tienda) | Habilita | `docs/runbooks/aviso-privacidad-captura-pey.md:10`; `docs/runbooks/campana-captura-pey.md:26`; `docs/compliance/inventario-de-datos.md:3`; `docs/compliance/inventario-de-datos.md:30`; `packages/postgres/migrations/009_notice_receipts.sql:2`; `packages/postgres/migrations/008_order_timeline.sql:2`; `packages/pagaqr/src/app/create-pagaqr.ts:69`; `docs/compliance/inventario-de-datos.md:52` |
| RLFPDPPP-2011:art.60.p.1.fr.III | Medidas según desarrollo tecnológico | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:164`; `docs/development/versiones.md:8`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.60.p.1.fr.IV | Medidas según consecuencias para titulares | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:215`; `docs/residuos-de-auditoria.md:11`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.60.p.2.fr.I | Factor adicional de número de titulares | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:151`; `docs/compliance/medidas-de-seguridad.md:17`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.60.p.2.fr.II | Factor adicional de vulnerabilidades previas | Indirecto (tienda) | Habilita en parte | `docs/residuos-de-auditoria.md:11`; `SECURITY.md:6`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.60.p.2.fr.III | Factor adicional de valor de datos para terceros | Indirecto (tienda) | Habilita | `packages/postgres/test/integration/timeline.test.ts:83` «stores and returns only the closed set of timeline fields»; `docs/architecture.md:274`; `docs/compliance/inventario-de-datos.md:3`; `docs/compliance/inventario-de-datos.md:30`; `packages/postgres/migrations/009_notice_receipts.sql:2`; `packages/postgres/migrations/008_order_timeline.sql:2`; `packages/pagaqr/src/app/create-pagaqr.ts:69`; `docs/compliance/inventario-de-datos.md:52` |
| RLFPDPPP-2011:art.60.p.2.fr.IV | Factores adicionales sectoriales y aplicables | Indirecto (tienda) | Habilita en parte | `SECURITY.md:35`; `docs/compliance/medidas-de-seguridad.md:17`; `docs/compliance/responsabilidad-compartida.md:1`; `docs/compliance/responsabilidad-compartida.md:85` |
| RLFPDPPP-2011:art.61.fr.I | Inventario de datos y sistemas de tratamiento | Indirecto (tienda) | Habilita en parte | `packages/postgres/test/integration/timeline.test.ts:83` «stores and returns only the closed set of timeline fields»; `docs/architecture.md:274`; `docs/env-reference.md:25`; `docs/compliance/inventario-de-datos.md:3`; `docs/compliance/inventario-de-datos.md:30`; `packages/postgres/migrations/008_order_timeline.sql:2`; `docs/compliance/inventario-de-datos.md:16`; `packages/postgres/migrations/010_link_notice_evidence.sql:3`; `packages/postgres/src/order-evidence.ts:78` |
| RLFPDPPP-2011:art.61.fr.II | Funciones y responsabilidades del personal | Indirecto (tienda) | Habilita en parte | `docs/runbooks/desplegar-la-demo.md:10`; `docs/runbooks/campana-captura-pey.md:24`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.61.fr.III | Análisis de riesgos de datos personales | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:215`; `docs/residuos-de-auditoria.md:11`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.61.fr.IV | Medidas aplicables e identificación de las implementadas | Indirecto (tienda) | Habilita | `packages/postgres/test/integration/migrations.test.ts:128` «keeps the order timeline insert-only for the application role»; `apps/demo/e2e/payment.spec.ts:313` «shows no sentinel value on success or error»; `docs/runbooks/desplegar-la-demo.md:30`; `docs/compliance/medidas-de-seguridad.md:1`; `packages/postgres/src/roles.ts:14`; `packages/pagaqr/test/unit/logger.test.ts:75` «never writes a trap value»; `packages/pagaqr/src/app/create-pagaqr.ts:69` |
| RLFPDPPP-2011:art.61.fr.IX | Registro de medios de almacenamiento | Indirecto (tienda) | Habilita | `docs/architecture.md:274`; `docs/runbooks/desplegar-la-demo.md:30`; `docs/runbooks/campana-captura-pey.md:24`; `docs/compliance/inventario-de-datos.md:3`; `docs/compliance/inventario-de-datos.md:30`; `packages/postgres/migrations/006_shared_route_stores.sql:5` |
| RLFPDPPP-2011:art.61.fr.V | Análisis documentado de brechas | Indirecto (tienda) | Habilita en parte | `docs/residuos-de-auditoria.md:11`; `docs/compliance/medidas-de-seguridad.md:17`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.61.fr.VI | Plan de trabajo de medidas faltantes | Indirecto (tienda) | Habilita en parte | `docs/residuos-de-auditoria.md:11`; `docs/development/carriles.md:12`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.61.fr.VII | Auditorías y revisiones de seguridad | Indirecto (tienda) | Habilita en parte | `docs/architecture.md:318`; `docs/runbooks/ci-por-sha.md:3`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.61.fr.VIII | Capacitación de quienes tratan los datos | Indirecto (tienda) | Habilita en parte | `packages/mcp/README.md:20`; `docs/runbooks/campana-captura-pey.md:24`; `docs/runbooks/desplegar-la-demo.md:10`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.62.fr.I | Actualizar medidas tras mejora continua | Indirecto (tienda) | Habilita en parte | `docs/residuos-de-auditoria.md:11`; `docs/development/carriles.md:12`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.62.fr.II | Actualizar medidas ante cambio sustancial de tratamiento | Indirecto (tienda) | Habilita en parte | `docs/runbooks/aviso-privacidad-captura-pey.md:10`; `docs/architecture.md:274`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.62.fr.III | Actualizar medidas tras vulneración del sistema | Indirecto (tienda) | Habilita en parte | `SECURITY.md:6`; `docs/runbooks/desplegar-la-demo.md:158`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.62.fr.IV | Actualizar medidas tras otra afectación de datos | Indirecto (tienda) | Habilita en parte | `SECURITY.md:6`; `docs/compliance/medidas-de-seguridad.md:17`; `docs/compliance/medidas-de-seguridad.md:1` |
| RLFPDPPP-2011:art.63.fr.I | Clasificar pérdida o destrucción no autorizada | Indirecto (tienda) | Habilita en parte | `packages/postgres/test/integration/migrations.test.ts:128` «keeps the order timeline insert-only for the application role»; `packages/postgres/README.md:102`; `docs/compliance/privacidad-del-checkout.md:98` |
| RLFPDPPP-2011:art.63.fr.II | Clasificar robo, extravío o copia no autorizada | Indirecto (tienda) | Habilita en parte | `apps/demo/e2e/payment.spec.ts:313` «shows no sentinel value on success or error»; `docs/runbooks/campana-captura-pey.md:26`; `docs/compliance/privacidad-del-checkout.md:98` |
| RLFPDPPP-2011:art.63.fr.III | Clasificar uso, acceso o tratamiento no autorizado | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:267` «hides the timeline from another buyer just like an unknown order»; `docs/architecture.md:215`; `docs/compliance/privacidad-del-checkout.md:98`; `packages/postgres/test/integration/fetch-routes.test.ts:1113` «reports the actual push limit and an opaque access denial»; `docs/compliance/privacidad-del-checkout.md:127` |
| RLFPDPPP-2011:art.63.fr.IV | Clasificar daño, alteración o modificación no autorizada | Indirecto (tienda) | Habilita en parte | `packages/postgres/test/integration/timeline.test.ts:45` «rolls confirmation and its notice back when the timeline is unavailable»; `packages/postgres/test/integration/migrations.test.ts:128` «keeps the order timeline insert-only for the application role»; `packages/postgres/README.md:102`; `docs/compliance/privacidad-del-checkout.md:98` |
| RLFPDPPP-2011:art.64 | Notificar sin dilación al confirmar una vulneración significativa | Indirecto (tienda) | Habilita en parte | `SECURITY.md:6`; `docs/runbooks/cobro-real-demo.md:60`; `docs/compliance/privacidad-del-checkout.md:98` |
| RLFPDPPP-2011:art.65.fr.I | Contenido del aviso: naturaleza del incidente | Indirecto (tienda) | Habilita en parte | `packages/postgres/README.md:95`; `docs/runbooks/cobro-real-demo.md:60`; `docs/compliance/privacidad-del-checkout.md:98` |
| RLFPDPPP-2011:art.65.fr.II | Contenido del aviso: datos comprometidos | Indirecto (tienda) | Habilita | `packages/postgres/test/integration/timeline.test.ts:83` «stores and returns only the closed set of timeline fields»; `docs/architecture.md:274`; `docs/compliance/privacidad-del-checkout.md:98`; `packages/postgres/src/order-evidence.ts:52`; `packages/postgres/migrations/009_notice_receipts.sql:2`; `docs/compliance/privacidad-del-checkout.md:127` |
| RLFPDPPP-2011:art.65.fr.III | Contenido del aviso: recomendaciones al titular | Indirecto (tienda) | Habilita en parte | `SECURITY.md:6`; `docs/compliance/privacidad-del-checkout.md:104`; `docs/compliance/privacidad-del-checkout.md:98` |
| RLFPDPPP-2011:art.65.fr.IV | Contenido del aviso: acciones correctivas inmediatas | Indirecto (tienda) | Habilita en parte | `docs/runbooks/campana-captura-pey.md:138`; `docs/runbooks/desplegar-la-demo.md:158`; `docs/compliance/privacidad-del-checkout.md:98` |
| RLFPDPPP-2011:art.65.fr.V | Contenido del aviso: canal para más información | Indirecto (tienda) | Habilita en parte | `SECURITY.md:6`; `docs/runbooks/aviso-privacidad-captura-pey.md:5`; `docs/compliance/privacidad-del-checkout.md:98` |
| RLFPDPPP-2011:art.66 | Análisis causal y medidas para evitar reincidencia | Indirecto (tienda) | Habilita en parte | `docs/residuos-de-auditoria.md:11`; `docs/runbooks/desplegar-la-demo.md:158`; `docs/compliance/privacidad-del-checkout.md:98` |
| RLFPDPPP-2011:art.67 | Calificar la transferencia dentro o fuera de México | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.68 | Consentimiento y deber de información en transferencias | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/runbooks/aviso-privacidad-captura-pey.md:5` |
| RLFPDPPP-2011:art.69 | Carga de acreditar la transferencia lícita | Indirecto (tienda) | Habilita en parte | `docs/runbooks/campana-captura-pey.md:198`; `docs/compliance/privacidad-del-checkout.md:131`; `docs/compliance/privacidad-del-checkout.md:98`; `docs/compliance/privacidad-del-checkout.md:127` |
| RLFPDPPP-2011:art.70 | Transferencias internas de grupo con políticas vinculantes | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| RLFPDPPP-2011:art.71 | Condiciones de transferencias nacionales | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.72 | Actuación del receptor como responsable conforme al aviso | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.73 | Formalización y acreditación de condiciones consentidas | Indirecto (tienda) | No verificable | `SECURITY.md:35`; `docs/runbooks/aviso-privacidad-captura-pey.md:5` |
| RLFPDPPP-2011:art.74 | Asunción equivalente en transferencias internacionales | Indirecto (proveedor) | No verificable | `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.75 | Instrumento para transferencia internacional | Indirecto (tienda) | No verificable | `docs/runbooks/desplegar-la-demo.md:30` |
| RLFPDPPP-2011:art.76 | Opinión facultativa de la autoridad sobre transferencias internacionales | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
