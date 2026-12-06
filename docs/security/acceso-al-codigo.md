# Acceso al código fuente de PagaQR

Cotejo por API de GitHub del 5 de diciembre de 2026. El repositorio es
público. La rama predeterminada es `main`.

| Origen del acceso | Resultado observado | Consulta |
| --- | --- | --- |
| Colaboradores | Dos cuentas con papel de administración, lectura y escritura. | `repos/pagaqr/pagaqr/collaborators?affiliation=all` |
| Equipos | Cero equipos asignados. | `repos/pagaqr/pagaqr/teams` |
| Llaves de despliegue | Cero llaves de lectura y cero con escritura. | `repos/pagaqr/pagaqr/keys` |
| Aplicaciones | Una instalación de Vercel en la organización, con selección de repositorios y permisos de escritura sobre contenido y pull requests. | `orgs/pagaqr/installations` |
| GitHub Actions | Permiso predeterminado de lectura. La opción que deja aprobar revisiones está desactivada. | `repos/pagaqr/pagaqr/actions/permissions/workflow` |
| Rama predeterminada | Regla contra borrado y avance forzado. Exige pull request, aprobación, revisión de propietarios del código y el check requerido en el commit al día. | `repos/pagaqr/pagaqr/rules/branches/main` |

Para repetir el cotejo, usa `gh api` y pagina los endpoints de listas.
Conserva solo conteos y papeles. Elimina nombres, identificadores de
personas y material de llaves antes de compartir la evidencia.

La consulta de repositorios incluidos en la instalación de Vercel devolvió
403 con la credencial utilizada. La consulta directa de la instalación para
el repositorio devolvió 401. Falta cotejar el alcance efectivo del permiso
de la aplicación por repositorio con una credencial autorizada.
[Instalaciones de GitHub Apps](https://docs.github.com/en/rest/apps/installations#list-repositories-accessible-to-the-user-access-token).
