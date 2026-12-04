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
