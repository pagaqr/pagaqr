# Disposiciones conjuntas Banxico-CNBV para IFPE DOF 2021-01-28, texto original del DOF

> Registro de requisitos para Disposiciones conjuntas Banxico-CNBV para IFPE.
>
> **Última actualización** · 2026-12-04 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · Disposiciones conjuntas Banxico-CNBV para IFPE, DOF 2021-01-28, texto original del DOF.
- **Fuente** · ifpe.html.
- **SHA-256** · `d6251fbb0e8899c99c3a31fb4ee05c7fb50c162e4b2bab085b7e5f99f5964bf9`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| No verificable | 40 |

Total de requisitos: 40.

## Hallazgos

Sin hallazgos abiertos.

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| IFPE-2021:art.1.def.canal | Delimitación de los Canales de Instrucción de una IFPE | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| IFPE-2021:art.1.def.tercero | Clasificación del tercero y de la prestación de servicios | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| IFPE-2021:art.5.fr.I.inc.a | Factor de conocimiento por contraseña bajo controles prescritos | Indirecto (proveedor) | No verificable | `packages/mcp/README.md:20`; `docs/runbooks/desplegar-la-demo.md:30` |
| IFPE-2021:art.5.fr.I.inc.b | Factor de conocimiento mediante cuestionario controlado | Indirecto (proveedor) | No verificable | `SECURITY.md:35` |
| IFPE-2021:art.5.fr.II.inc.a | Factor de posesión: seguridad contra copia y alteración | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/contrato-pey-real.md:3` |
| IFPE-2021:art.5.fr.II.inc.b | Factor de posesión: unicidad, vigencia y supuesto por operación | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/contrato-pey-real.md:3` |
| IFPE-2021:art.5.fr.II.inc.c | Factor de posesión: conocimiento posterior a generación y uso | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/contrato-pey-real.md:3` |
| IFPE-2021:art.5.fr.III | Factor inherente a características del cliente | Indirecto (proveedor) | No verificable | `SECURITY.md:35` |
| IFPE-2021:art.6.fr.I | Solicitud de autorización con proceso y tecnología aprobados por órgano de administración | Indirecto (proveedor) | No verificable | `SECURITY.md:35` |
| IFPE-2021:art.6.fr.II | Solicitud de autorización con descripción de transmisión y resguardo | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/desplegar-la-demo.md:30` |
| IFPE-2021:art.7.fr.I | Autenticación con identificador del cliente | Indirecto (proveedor) | No verificable | `apps/demo/src/pagaqr/access.ts:10`; `SECURITY.md:35` |
| IFPE-2021:art.7.fr.II | Autenticación con factor y conservación de evidencia | Indirecto (proveedor) | No verificable | `apps/demo/e2e/payment.spec.ts:313` «shows no sentinel value on success or error»; `docs/runbooks/contrato-pey-real.md:3` |
| IFPE-2021:art.8.fr.I | Dos factores independientes al administrar beneficiarios | Indirecto (proveedor) | No verificable | `packages/pagaqr/src/adapters/config/index.ts:69`; `docs/runbooks/contrato-pey-real.md:3` |
| IFPE-2021:art.8.fr.II | Dos factores al modificar factores de autenticación | Indirecto (proveedor) | No verificable | `packages/mcp/README.md:20`; `docs/runbooks/contrato-pey-real.md:3` |
| IFPE-2021:art.8.fr.III | Dos factores al solicitar estados de cuenta | Indirecto (proveedor) | No verificable | `SECURITY.md:35` |
| IFPE-2021:art.8.fr.IV | Dos factores al cambiar el medio de notificación | Indirecto (proveedor) | No verificable | `SECURITY.md:35`; `docs/runbooks/contrato-pey-real.md:3` |
| IFPE-2021:art.11.fr.III | Informar al cliente cuando sale por enlace a servicio de tercero | Indirecto (proveedor) | No verificable | `packages/checkout-react/src/checkout.tsx:405`; `SECURITY.md:35` |
| IFPE-2021:art.16.p.1 | Cifrar información personal y sensible de infraestructura propia o de terceros | Indirecto (proveedor) | No verificable | `apps/demo/e2e/payment.spec.ts:313` «shows no sentinel value on success or error»; `docs/runbooks/campana-captura-pey.md:26`; `docs/runbooks/desplegar-la-demo.md:30` |
| IFPE-2021:art.16.p.2 | Excepción limitada de información operativa separada y disociada | Indirecto (proveedor) | No verificable | `packages/postgres/test/integration/timeline.test.ts:83` «stores and returns only the closed set of timeline fields»; `docs/architecture.md:274` |
| IFPE-2021:art.16.p.3 | Custodia y uso autorizado de mecanismos de descifrado | Indirecto (proveedor) | No verificable | `docs/runbooks/campana-captura-pey.md:26`; `docs/runbooks/campana-captura-pey.md:51` |
| IFPE-2021:art.23.p.1 | Restringir puertos y acceso físico a infraestructura propia | Indirecto (proveedor) | No verificable | `docs/runbooks/desplegar-la-demo.md:30` |
| IFPE-2021:art.23.p.2 | Asegurar las mismas restricciones en infraestructura contratada | Indirecto (proveedor) | No verificable | `docs/runbooks/desplegar-la-demo.md:30`; `docs/runbooks/campana-captura-pey.md:51` |
| IFPE-2021:art.24.fr.I | Controles de acceso lógico a infraestructura y software | Indirecto (proveedor) | No verificable | `packages/postgres/test/integration/migrations.test.ts:128` «keeps the order timeline insert-only for the application role»; `packages/postgres/src/roles.ts:21`; `docs/runbooks/desplegar-la-demo.md:30` |
| IFPE-2021:art.24.fr.II | Gestión de usuarios y contraseñas de infraestructura | Indirecto (proveedor) | No verificable | `packages/mcp/README.md:20`; `docs/runbooks/desplegar-la-demo.md:30` |
| IFPE-2021:art.24.fr.III | Monitoreo y auditoría individual de accesos y cambios | Indirecto (proveedor) | No verificable | `docs/architecture.md:274`; `SECURITY.md:6` |
| IFPE-2021:art.25 | Políticas de personal, uso de recursos y evaluación anual de riesgos | Indirecto (proveedor) | No verificable | `docs/development/carriles.md:12`; `docs/runbooks/desplegar-la-demo.md:10` |
| IFPE-2021:art.35.p.1 | Contar con una persona con función de CISO | Indirecto (proveedor) | No verificable | `docs/runbooks/desplegar-la-demo.md:10`; `SECURITY.md:35` |
| IFPE-2021:art.35.p.2 | Designación, independencia y separación frente a operación | Indirecto (proveedor) | No verificable | `docs/development/carriles.md:12`; `docs/runbooks/desplegar-la-demo.md:10` |
| IFPE-2021:art.42.fr.I.p.1 | Aviso inmediato de incidente a Banxico y CNBV | Indirecto (proveedor) | No verificable | `SECURITY.md:6`; `SECURITY.md:35` |
| IFPE-2021:art.42.fr.I.p.2 | Complemento del aviso dentro de cinco días hábiles | Indirecto (proveedor) | No verificable | `SECURITY.md:6`; `SECURITY.md:35` |
| IFPE-2021:art.42.fr.I.p.3 | Reportar eventos relevantes bajo criterios de la IFPE | Indirecto (proveedor) | No verificable | `SECURITY.md:6`; `docs/architecture.md:191` |
| IFPE-2021:art.42.fr.II | Investigación inmediata y plan a supervisores en plazo | Indirecto (proveedor) | No verificable | `SECURITY.md:6`; `docs/runbooks/desplegar-la-demo.md:158` |
| IFPE-2021:art.42.fr.III.p.1 | Avisar a clientes dentro de 24 horas en supuesto de pérdida o exposición | Indirecto (proveedor) | No verificable | `docs/runbooks/aviso-privacidad-captura-pey.md:10`; `SECURITY.md:35` |
| IFPE-2021:art.42.fr.III.p.2 | Informar medidas y sustituir medios o factores cuando proceda | Indirecto (proveedor) | No verificable | `docs/runbooks/campana-captura-pey.md:138`; `docs/runbooks/contrato-pey-real.md:3` |
| IFPE-2021:art.42.fr.III.p.3 | Contenido y constancia del aviso en la investigación | Indirecto (proveedor) | No verificable | `docs/runbooks/campana-captura-pey.md:198`; `SECURITY.md:6` |
| IFPE-2021:art.43.p.1 | Notificar contingencias operativas que duren al menos 30 minutos | Indirecto (proveedor) | No verificable | `docs/architecture.md:191`; `docs/runbooks/desplegar-la-demo.md:158` |
| IFPE-2021:art.43.p.2 | Notificar al supervisor en 60 minutos con datos de la contingencia | Indirecto (proveedor) | No verificable | `docs/architecture.md:191`; `docs/runbooks/desplegar-la-demo.md:158` |
| IFPE-2021:art.43.p.3 | Investigar de inmediato y entregar resultados en cinco días hábiles | Indirecto (proveedor) | No verificable | `docs/runbooks/desplegar-la-demo.md:158`; `SECURITY.md:6` |
| IFPE-2021:art.43.p.4 | Informar al cliente de afectación de canales en el término previsto | Indirecto (proveedor) | No verificable | `docs/architecture.md:215`; `docs/runbooks/desplegar-la-demo.md:158` |
| IFPE-2021:art.43.p.5 | Publicar afectación y avisar al cliente afectado | Indirecto (proveedor) | No verificable | `SECURITY.md:6`; `docs/runbooks/desplegar-la-demo.md:158` |
