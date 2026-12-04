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
