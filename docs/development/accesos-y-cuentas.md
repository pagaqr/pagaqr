# Cuentas, roles y credenciales

| Servicio | Titular o custodio | Finalidad y evidencia a registrar |
| --- | --- | --- |
| GitHub | Jorge y Erasmo, dueños del proyecto | Administración, PR y ambientes. Verifica MFA, miembros, apps, credenciales de CI, equipos y excepciones de reglas. |
| npm | Jorge, aprobador de publicación | Verifica 2FA, configuración de publicación de confianza, alcance y aprobaciones. |
| Vercel | Erasmo, operador de demo y sonda | Verifica MFA, rol del equipo, proyecto, ambientes, chequeos y credenciales de despliegue. |
| Neon | Operador designado de la base | Verifica MFA de consola, cuentas de servicio, dueño de migración y rol efectivo de runtime. |
| pey | Titular de la cuenta del comercio | Verifica MFA disponible, ámbito de llave, webhook, cuenta y autorizados en el portal. |

Conserva el inventario nominal en el registro privado. Por identidad humana o
de servicio anota titular, patrocinador, rol, entorno, alcance, alta,
vencimiento, última actividad, método de MFA, fecha y evidencia de
verificación. Para un servicio sin MFA interactivo registra su identidad,
emisor, permisos y caducidad. Las cuentas personales de administración
exigen MFA y los controles del proveedor se acreditan en su consola.

Las personas aprueban cambios, elevaciones y publicación. Los agentes operan
en el alcance de desarrollo asignado con permisos acotados y revisión humana,
sin credenciales de aprobación ni administración permanente. Jorge revisa la
necesidad, identidad, alcance, controles y vencimiento antes de elevar permisos.
Registra aprobación y verifica el retiro al vencer.

Cada mes y antes de publicar revisa inactividad, tokens, llaves, identidades
de servicio y el registro de auditoría de GitHub. Investiga cambios de roles,
reglas, apps, ambientes y actividad inesperada. Da de baja accesos sin
justificación vigente. Ante una baja, retira roles y accesos a proyectos,
invalida sesiones y revoca o rota la credencial relacionada. Confirma la
pérdida de acceso y la continuidad del servicio.

Con una identidad autorizada, consulta
`gh api orgs/pagaqr --jq .two_factor_requirement_enabled`. El valor esperado
es `true`. Conserva la fecha de cada verificación sin copiar valores de
[llaves](../runbooks/politica-de-llaves.md).

## Inventario operativo por servicio

| Identidad o activo | Alcance y evidencia disponible | Ciclo de vida |
| --- | --- | --- |
| Jorge y Erasmo en GitHub | Dueños de revisión en `.github/CODEOWNERS:4`. La consulta de organización del 4 de diciembre devolvió MFA obligatorio y DCO web activo. | Coteja miembros, revisores de ambientes y permisos de apps antes de publicar. |
| Identidad de trabajo de agentes | Permisos mínimos por repositorio y encargo. Se registra por separado de los dueños humanos. | Inventario nominal privado, expiración y revocación por agente. |
| Publicador OIDC de npm | `release.yml` solicita identidad temporal con `id-token: write` en `npm-staging` (`.github/workflows/release.yml:85`). | Revisa confianza y elimina la relación cuando se retire el paquete o cambie el publicador. |
| Servicio de Vercel | Identidades de verificación, demo y sonda, en proyectos separados. `.github/workflows/deploy-verify.yml:36`. | Erasmo revisa vínculo Git, alcance, ambientes y credenciales. Retira el proyecto y sus permisos al cerrar el servicio. |
| Dueño y aplicación en Neon | El dueño migra. El rol de aplicación tiene permisos limitados. `apps/demo/dev/prepare-database.mjs:6` y `packages/postgres/src/roles.ts:14`. | Acredita roles de la base efectiva. Revoca al retirar cada entorno según la política de respaldos. |
| Cuenta de cobro pey | Custodio de la tienda. El SDK vincula la cuenta y perfil al arranque. `packages/pagaqr/src/app/create-pagaqr.ts`. | Acredita llave, autorización, baja del destino y conciliación de pendientes. |
| SDK, demo, sonda y artefactos | Versión por manifiesto y catálogo. GitHub conserva el paquete, SBOM y verificación por SHA del flujo de publicación. | Revisa versión disponible, retiros y copias según el responsable. |

Al corte, considera inactiva cualquier identidad temporal vencida o acceso
sin trabajo vigente y sin actividad en la revisión mensual. Registra las
excepciones operativas con dueño y próxima revisión. La evidencia pública
identifica servicios y roles de referencia. Los inventarios nominales de
proveedores, fechas de actividad y sesiones requieren el acceso autorizado
de los operadores y se conservan en su propio registro.
