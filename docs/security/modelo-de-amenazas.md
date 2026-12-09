# Modelo de amenazas de PagaQR

## Activos y fronteras

Protege el pedido y su importe, la confirmación única, el efecto de entrega,
la evidencia, las credenciales y los datos del comprador. El navegador y las
entradas HTTP llegan sin confianza. La tienda controla el servidor, el lector
de pedidos y la base. pey emite el mensaje y firma el aviso. El banco autoriza
y CoDi/SPEI liquida. El equipo controla el código y delega la compilación,
publicación y alojamiento a servicios con identidades separadas.

| Flujo | Frontera y control |
| --- | --- |
| Cobro | Comprador → servidor → pey. Autoriza sesión y origen, toma la foto del servidor y reserva en la base (`packages/pagaqr/src/adapters/fetch/routes.ts:156`, `packages/postgres/migrations/001_initial.sql:17`). |
| Aviso | pey → webhook → consulta autenticada → base. Verifica los bytes y coteja estado, cuenta, referencias y centavos antes de decidir (`packages/pagaqr/src/adapters/fetch/index.ts:22`, `packages/pagaqr/src/core/decision.ts:254`). |
| Conciliación | Programador autenticado → SDK → pey por cuenta → base. Revisa transacciones incluso si falta el aviso (`apps/demo/src/app/api/pagaqr/cron/route.ts:10`, `packages/pagaqr/src/ports/inbound.ts:61`). |
| Entrega | Base → trabajador de la tienda → acuse. El comercio deduplica el efecto por pedido antes de acusar (`packages/pagaqr/src/ports/inbound.ts:64`). |
| Instalación | Asistente → MCP local → archivos del comercio. La tienda limita el acceso al proyecto y captura los secretos en la terminal local (`packages/mcp/src/capture-cli.ts:14`). |
| Publicación | Rama → CI por SHA → paquete → npm. El workflow archiva evidencia y prepara la publicación con procedencia, sujeta a aprobación (`.github/workflows/release.yml:71`, `.github/workflows/release.yml:100`). |

## Riesgos y controles

La calificación es inherente, antes de aplicar controles. Usa la
[escala y reglas de aceptación](gestion-de-riesgos.md#evaluación-y-aceptación).
La [matriz de riesgos](matriz-de-riesgos.md) enlaza cada control ejecutable
con su prueba y su mutante, e identifica los riesgos bajo responsabilidad externa.

| Riesgo | Impacto | Probabilidad | Control y evidencia a revisar |
| --- | --- | --- | --- |
| Total, referencia o versión adulterados | Alto | Alta | Foto del servidor y decisión por centavos exactos. Comprueba monto distinto y carrera de versión. |
| Aviso falso, reentregado o tardío | Alto | Alta | Verificación de firma, consulta a pey y unicidad. Comprueba que cada variante evita la confirmación indebida. |
| Pedido ajeno o abuso de notificaciones al celular | Alto | Alta | Autorización opaca, cupos, reloj y almacén compartido. Contrasta una sesión propia con otra y revisa el límite. |
| Pérdida de confirmaciones, rastro o acuses al restaurar | Alto | Media | Rol dedicado y [recuperación aislada](../runbooks/recuperar-pagos.md). Coteja el intervalo posterior al respaldo antes de reabrir. |
| Exposición de llaves o datos en navegador, logs o herramientas | Alto | Media | Custodia, lista permitida de logs y permisos mínimos. Revisa [revocación](../runbooks/politica-de-llaves.md). |
| Dependencia, workflow o paquete alterados | Alto | Media | Revisión, escaneo, CI por SHA y [procedencia de la versión](../runbooks/publicar-paquetes.md). |
| Agotamiento del cupo de cobros o creación masiva de pedidos | Medio | Alta | Límite por IP en el borde de la tienda, cupo global como respaldo e interruptor de cobros. En la demo, una regla del Firewall de Vercel limita a 20 peticiones POST de pedido o cobro por IP cada 10 minutos, y el cupo es de 3000 cobros por hora. Comprueba que el borde responde 429 antes que el SDK. |
| Base que deja de responder en una conexión abierta, o bitácora inundada para esconder una alerta | Medio | Media | Cada pool que atiende peticiones acota también la espera del cliente con `query_timeout`, y el receptor de avisos responde dentro de su plazo para que pey reintente. El receptor de reportes CSP registra cada directiva a lo más una vez por minuto. Se probó en el [pentest local](pentest-local.md). |
| Efecto de entrega repetido tras reintento | Alto | Media | Concesión con vencimiento y deduplicación en la tienda. Comprueba el efecto externo y el acuse durable. |

Revisa al cambiar una frontera, antes de publicar y después de un incidente.
Registra el dueño, cambios de riesgo y evidencia revisada. Contrasta los
[residuos abiertos](../residuos-de-auditoria.md) con el control vigente.

## Funciones y dependencias sensibles

- `standardwebhooks` verifica autenticidad con secretos compartidos, y `zod`
  valida entradas HTTP. Cambios en cualquiera requieren revisar bytes exactos,
  tamaño, validación y respuestas del receptor.
  (`packages/pagaqr/src/adapters/fetch/index.ts:22`,
  `packages/pagaqr/src/adapters/fetch/routes.ts:59`.)
- El adaptador de pey usa `fetch` con credencial de servidor. Revisa destino,
  redirecciones, autenticación y precisión de la respuesta al cambiar el
  cliente (`packages/pagaqr/src/adapters/pey/index.ts:154`).
- El driver `pg` ejecuta transacciones y el instalador de roles cambia
  privilegios. Separa migración y runtime y coteja permisos efectivos
  (`packages/postgres/src/persistence.ts:1`,
  `packages/postgres/src/roles.ts:14`).
- Revisa escritura de archivos y captura de secretos en el MCP y permisos de
  publicación en los workflows (`packages/mcp/src/template.ts:1`,
  `packages/mcp/src/capture-cli.ts:14`, `.github/workflows/release.yml:100`).

En una copia desechable, `pnpm vitest run --project postgres-integracion`
debe acreditar las restricciones de persistencia con un rol de aplicación.

## Dependencia que representa la carga del QR

`qrcode` codifica únicamente la carga entregada por la pasarela cuando se
necesita construir la imagen PNG. Un cambio de esta dependencia requiere
comprobar que la imagen conserva esa carga, que solo corresponde al intento
actual y que se retira al vencer. `packages/pagaqr/src/adapters/fetch/routes.ts:2`
y `packages/pagaqr/src/adapters/fetch/routes.ts:230`.

## Asistente de instalación

El puesto del operador es una frontera nueva. La persona autoriza los cambios
en una terminal que controla. El asistente local administra el recorrido. pey,
PostgreSQL y Vercel conservan su propia autorización. Las respuestas de los
servicios, el contenido de la tienda y los datos que el MCP describe se tratan
como datos sin autoridad para pedir credenciales u operar la terminal.

| Frontera | Tratamiento previsto |
| --- | --- |
| Persona → terminal local | Aviso para la IA, TTY de entrada y salida, rechazo de CI, argumentos inesperados y credenciales del asistente en el entorno. Cada acción externa requiere aprobación. La captura oculta mantiene los valores en memoria durante la sesión. |
| Marco → pasos → servicios | El marco muestra cambios redactados. `inspect` consulta estado sin escribir en servicios y `apply` se ejecuta después de confirmar. Un reintento comprueba el estado actual para evitar duplicados. |
| Conexión de dueño → PostgreSQL | Uso local acotado a preparar el rol y aplicar migraciones. Solo la URL del rol de aplicación se destina a la tienda. |
| Asistente → Vercel | La persona confirma proyecto y entorno. El token autoriza las llamadas a Vercel y se conserva en la sesión local. Los valores de la tienda se cargan como sensibles cuando corresponde. |
| Plantilla → build | Check debe fallar antes de compilar si deja de sostenerse un control cubierto de la tienda. La construcción y el paquete distribuido requieren su propia evidencia. |

Una llamada sin TTY no llega a capturar credenciales ni a operar servicios.
TTY acredita la clase de canal. Su presencia no autentica a una persona ni
protege contra automatización que controle una terminal, grabadores de
sesión o un equipo comprometido. La persona mantiene la sesión fuera de las
herramientas de la IA y revisa el destino antes de confirmar.

El [contrato de los pasos](../../packages/mcp/src/setup/step.ts#L29-L53)
define captura, inspección y escritura. La
[matriz del asistente](matriz-de-riesgos.md#asistente-de-instalación)
distingue los controles ya comprobados en el MCP de los que faltan
acreditar en el ejecutable nuevo.
