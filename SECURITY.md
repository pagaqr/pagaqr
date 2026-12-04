# Política de seguridad

## Reporte privado y buena fe

Reporta en el [formulario privado de GitHub](https://github.com/pagaqr/pagaqr/security/advisories/new).
Si falla, escribe a `pagarqr@gmail.com`. Incluye paquete, versión o SHA,
entorno, impacto y pasos mínimos con datos sintéticos. Se aceptan reportes
en español e inglés. El equipo acusa recibo en hasta 72 horas.

El alcance incluye este repositorio y los paquetes `pagaqr` y `@pagaqr/*`.
La investigación de buena fe dentro de ese alcance es autorizada por el
proyecto en repositorios, cuentas e instalaciones que tú controles.
Limita las pruebas a datos sintéticos y detente si encuentras datos ajenos.
Evita la interrupción, la modificación de datos ajenos y la divulgación
prematura. El proyecto se compromete a abstenerse de iniciar acciones por
investigación que cumpla estas condiciones. Los proveedores, bancos y
tiendas autorizan las pruebas de sus propios sistemas.

## Severidad y plazos

Coordinación registra alcance, versiones, responsable y riesgo en el
[registro de vulnerabilidades](docs/security/gestion-de-riesgos.md#seguimiento).
Clasifica con [CVSS v4.0](https://www.first.org/cvss/v4.0/specification-document)
y conserva el vector. Prioriza también exposición activa, dinero, datos
personales y disponibilidad. Contén de inmediato un compromiso activo.

| Severidad | CVSS | Objetivo de corrección desde la confirmación |
| --- | --- | --- |
| Crítica | 9.0–10.0 | 7 días naturales |
| Alta | 7.0–8.9 | 30 días naturales |
| Media | 4.0–6.9 | 60 días naturales |
| Baja | 0.1–3.9 | 90 días naturales |

Si peligra el plazo, informa en privado a quien reportó, comunica la
mitigación disponible y registra la fecha revisada y su responsable. Una
corrección requiere evidencia de que el control vuelve a funcionar.

## Divulgación y versiones soportadas

Acordamos en privado la fecha de divulgación y mantenemos un embargo mientras
se prepara la corrección y se coordina su despliegue. Publicamos el aviso en
[GitHub Security Advisories](https://github.com/pagaqr/pagaqr/security/advisories)
con alcance, versiones afectadas y corregidas, mitigación, instrucciones de
actualización, CWE y CPE aplicable. Solicitamos un CVE cuando corresponda y
usamos el identificador existente si ya se asignó. Damos crédito si la persona
que reportó lo autoriza.

En la serie `0.x` cada paquete recibe correcciones en su última versión
publicada, desde su publicación hasta que se publica la siguiente del mismo
paquete. Las versiones anteriores se actualizan a la versión corregida
indicada en el aviso. La tienda puede suscribirse a los avisos y releases de
GitHub y a las alertas de dependencias de su repositorio. Verifica la
[procedencia de la versión](docs/runbooks/publicar-paquetes.md#verificar-y-completar-una-versión)
antes de desplegar el parche.

El [plan de respuesta](docs/runbooks/respuesta-a-incidentes.md) rige la
contención y coordinación operativa. En el repositorio, CI ejecuta el escaneo
de secretos en `secret-scan` (`.github/workflows/ci.yml`). Instala Gitleaks y habilita el hook versionado con
`git config --local core.hooksPath .githooks`, o integra el escaneo en tus
hooks existentes. El hook rechaza commits si falta el ejecutable
(`.githooks/pre-commit`).

Con acceso autorizado, consulta `gh api repos/pagaqr/pagaqr/private-vulnerability-reporting
--jq .enabled`. La salida esperada es `true`.

La guía [Cómo auditar PagaQR](docs/compliance/como-auditar.md) indica cómo
cotejar los controles y la evidencia publicada para un SHA.

## English summary

Report vulnerabilities privately through
[GitHub](https://github.com/pagaqr/pagaqr/security/advisories/new) or email
`pagarqr@gmail.com`. Include the affected version, impact and a synthetic
reproduction. We acknowledge reports within 72 hours, protect good-faith
research within the scope above and coordinate disclosure. The latest
published `0.x` release of each package receives security fixes.
