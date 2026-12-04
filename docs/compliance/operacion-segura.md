# Operación segura para la tienda

- **Borde y rutas.** Aplica WAF y límites de tasa y tamaño por ruta, sesión
  o cuenta, con un límite específico para el webhook. Configura `429` y reintentos según el acuerdo del proveedor.
  Si usas procesamiento asíncrono, valida antes de encolar y registra de
  forma durable antes de acusar. Conserva el orden y la idempotencia.
  [Inventario de rutas](../../packages/pagaqr/README.md#rutas-http).
- **Pedido.** Valida catálogo, cantidades, precios, descuentos e impuestos en el
  servidor. El SDK usa la versión y total de la foto del pedido y coteja
  los centavos con la evidencia de pey
  (`packages/pagaqr/src/adapters/fetch/routes.ts:163`,
  `packages/pagaqr/src/core/decision.ts:254`).
- **Señales.** Sincroniza el reloj de servidores, base y colectores con una
  fuente confiable. Correlaciona intentos, redirecciones si existen, avisos,
  llaves rotadas, límites, discrepancias y latencia. Agrega tiempo, entorno,
  ruta y, si hace falta, IP obtenida de un proxy confiable en tu capa HTTP.
  Minimiza y limita acceso y retención. Define alertas y revisión de abuso
  por ráfagas, rotación de celulares, firmas inválidas y segundos abonos.
  El SDK filtra los campos de diagnóstico permitidos
  (`packages/pagaqr/src/adapters/logger/index.ts:92`).
- **Identidad y dinero.** Activa MFA para operadores de hosting, base y
  pey cuando el proveedor lo habilite. Separa quién prepara y quién
  aprueba una devolución o una resolución con movimiento de dinero.
  Registra ambas autorizaciones y el efecto antes de cerrar la incidencia.
- **Datos.** Cifra la base, respaldos y exportaciones y prueba su
  restauración aislada. Revisa salidas de navegador, logs, errores,
  diagnósticos, reportes y despliegues de todos los entornos con datos
  sintéticos. Bloquea la salida de secretos, números, cuerpos crudos y
  referencias ajenas. Usa el [inventario](inventario-de-datos.md) y registra
  [medidas y accesos](medidas-de-seguridad.md).

En un entorno aislado, rebasa el cupo autorizado en el borde. Espera
`429` antes de llamar a pey. Comprueba además que una sesión ajena
reciba el mismo `404` que un pedido inexistente.

## Estación y asistente local

- **Protecciones de la estación.** Integración activa las mitigaciones del
  sistema para memoria y procesos según la política de su equipo. Ejecuta
  el MCP con el [modelo de permisos de Node](../../packages/mcp/README.md),
  limitado a las rutas reales que necesita. Empieza con diagnóstico de
  solo lectura y comprueba con archivos sintéticos que un recurso fuera
  del proyecto queda inaccesible. Registra la configuración efectiva del host.
- **Identidad y autorización.** El operador inicia el cliente MCP desde
  una cuenta de trabajo autenticada y con privilegios mínimos. Restringe
  su configuración y la raíz del proyecto a las personas autorizadas.
  Conserva el transporte por stdio local. Habilita escritura e instalación
  solo durante una sesión aprobada y verifica que el modo de diagnóstico
  no ofrezca esas operaciones.
- **Consumo.** Configura en el cliente tiempo máximo, concurrencia, número
  de invocaciones y presupuesto de contexto por sesión. Evita reintentos
  ilimitados y detén la sesión si rebasa el presupuesto. El diagnóstico
  devuelve nombres y estados de un conjunto fijo de dependencias y
  rechaza entradas locales sobredimensionadas.
- **Contexto.** Mantén llaves, archivos de entorno, avisos crudos y datos
  del comprador fuera de prompts, instrucciones ocultas, descripciones
  de herramientas y resultados adjuntos. Captura secretos por la
  terminal local. Trata las salidas del MCP como datos y aplica permisos
  en el cliente y el sistema. Comprueba con un centinela sintético que
  su valor no aparece en el contexto ni en la bitácora.

## Ciclo de cambios de la integración

Clasifica el cambio por impacto en cobro, datos y disponibilidad. Antes
de implementarlo, identifica frontera, campos y resultados que debe
preservar. Antes de integrar, ejecuta pruebas con datos sintéticos,
mantén una aprobación diferente del autor y anota la evidencia del SHA.
Si cambias firma, cobro o persistencia, incluye caso negativo y
comprobación de duplicados, versiones, destino y monto. No copies
cabeceras, cuerpos crudos ni secretos a la bitácora. Verifica el
artefacto exacto y los permisos del destino antes de promoverlo.

Deja una ruta de reversión. Si hubo migración, conserva el esquema
compatible y coteja antes de restaurar. Al recibir una alerta, consulta
el colector autorizado, cruza hora, fuente, estado del pago y alcance.
Clasifica firma inválida y límites como revisión, y discrepancia de
confirmación, conflicto del recibo o caída sostenida como atención
crítica. El responsable incorpora el hallazgo, aplica el
[runbook de incidentes](../runbooks/respuesta-a-incidentes.md)
y verifica que cese la señal. Conserva seguimiento y evidencia de su
recepción en el colector del entorno cuando aplique.
[Controles observados en la demo](controles-de-la-demo.md) y [centralización de alertas](#centralización-de-alertas).

Índice de secciones

- [Estación y asistente local](#estación-y-asistente-local)
- [Ciclo de cambios de la integración](#ciclo-de-cambios-de-la-integración)
- [Centralización de alertas](#centralización-de-alertas)

## Centralización de alertas

Designa un destino con acceso restringido para el proyecto y ambiente.
Para cada fuente anota conector, destino, campos permitidos y responsable.
Separa la escritura de la consulta. En el colector conserva fuente, hora
UTC, ambiente, código de evento y prioridad. Descarta cuerpos, cabeceras,
parámetros de URL, consultas SQL, identificadores de compradores y secretos
antes de indexar. Sigue la retención del
[inventario de registros](../security/inventario-de-registros.md).

Este ejemplo usa el mismo sitio y organización de Datadog para ambos
conectores. Aplica la configuración en un ambiente de prueba autorizado
antes de enviar registros de producción.

1. En **Vercel → Marketplace → Datadog**, vincula el proyecto de la tienda
   y habilita **Log Drain** para los logs de runtime del ambiente elegido.
   Incluye las funciones de pedidos, pagos, avisos y cron, y los eventos
   del borde que revisa la tienda. Si el drenaje tiene reglas de muestreo,
   recoge el 100 % de las rutas que vas a comprobar. El SDK y el receptor
   ya usan `writeDemoTelemetry`. Conserva ambos tipos de salida
   `stdout` y `stderr` en el colector. La aplicación escribe el evento
   original en el primero y las alertas `security_alert` en el segundo
   (`apps/demo/src/pagaqr/compose.ts:55`,
   `apps/demo/src/pagaqr/telemetry.ts:28`).
   [Conector de Vercel](https://docs.datadoghq.com/integrations/vercel/).
2. En **Neon → Integrations → Datadog → Add**, selecciona el mismo sitio
   de Datadog y habilita **Postgres logs**. Usa una credencial de ingesta
   en el panel. El conector puede incluir todos los cómputos del proyecto.
   Prueba con un proyecto aislado y filtra por `project_id` y
   `endpoint_id` para distinguir la base del ambiente. Mantén apagado el
   registro de texto de consultas. Si pey ofrece un flujo de alertas al
   comercio, conecta su salida autorizada al mismo destino y etiqueta
   `pey` como fuente. Conserva la procedencia de las señales locales de
   la pasarela cuando no exista un conector del proveedor.
   [Integración de Neon](https://neon.com/docs/guides/datadog#export-postgres-logs-to-datadog).
3. Comprueba de extremo a extremo con la hora UTC y el despliegue
   anotados. En un Preview autorizado con `CRON_SECRET` configurado, haz un
   `GET /api/pagaqr/cron` sin cabecera de autorización. Espera `401`.
   En el destino deben aparecer `cron_unauthorized` y su
   `security_alert`, con prioridad `review`. Conecta y desconecta un
   cliente autorizado de la base de prueba. Busca ambos registros de la
   conexión y la alerta de Vercel en la misma vista central, filtrando por
   sus etiquetas y por el intervalo anotado. Si hay conector de pey,
   repite con su evento de prueba autorizado. En el colector, configura
   una regla por código de evento que envíe al canal de guardia y
   comprueba su recepción. Conserva solo origen, hora, ambiente, evento,
   destino y resultado. Si falta una fuente o el aviso al canal no
   llega, revisa filtros, muestreo y permisos antes de darlo por validado.

Los nombres de menús y la disponibilidad de conectores dependen del plan.
El panel de logs de cada proveedor permite revisar su propia fuente.
La validación de centralización requiere ver juntas las fuentes
habilitadas y comprobar la entrega de alertas.
