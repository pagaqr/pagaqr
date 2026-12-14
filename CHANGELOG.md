<!-- markdownlint-disable MD013 MD024 -->
# Changelog

Todas las modificaciones notables de este proyecto están documentadas en este archivo.

El formato está basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/),
y este proyecto adhiere al [Versionado Semántico](https://semver.org/spec/v2.0.0.html).

## 📖 Guía de Uso

### ¿Cómo documentar cambios?

Cuando realices cambios en el proyecto, **documéntalos en la sección `[Unreleased]`** usando las categorías estándar:

#### Categorías Estándar (Keep a Changelog 1.1.0)

1. **`Added`** ✨ - Nuevas funcionalidades
   - Nuevos componentes, endpoints, features completos
   - Ejemplo: "Nuevo sistema de autenticación con OAuth2"

2. **`Changed`** 🔄 - Cambios en funcionalidades existentes
   - Modificaciones a comportamiento actual
   - Ejemplo: "Cambio en formato de respuesta de endpoint /users"

3. **`Deprecated`** ⚠️ - Funcionalidades obsoletas (pero aún disponibles)
   - Avisos de eliminación futura
   - Ejemplo: "API v1 deprecated, migrar a v2 antes de 2025-12-31"

4. **`Removed`** 🗑️ - Funcionalidades eliminadas
   - Breaking changes por eliminación
   - Ejemplo: "Eliminado soporte para Node.js 16"

5. **`Fixed`** 🐛 - Correcciones de bugs
   - Fixes de comportamiento incorrecto
   - Ejemplo: "Corregido leak de memoria en connection pool"

6. **`Security`** 🔒 - Parches de seguridad
   - Vulnerabilidades resueltas
   - Ejemplo: "Parchada vulnerabilidad SQL injection en endpoint /search"

#### Buenas Prácticas

- ✅ **Escribe para humanos**: Explica QUÉ cambió y POR QUÉ, no solo CÓMO
- ✅ **Una entrada por cambio notable**: Agrupa cambios relacionados
- ✅ **Usa verbos en infinitivo**: "Agregar", "Corregir", "Eliminar"
- ✅ **Incluye referencias**: Links a issues, PRs, documentación
- ✅ **Menciona breaking changes**: Usa badge `⚠️ BREAKING` si aplica

#### Ejemplo de Entrada Correcta

```markdown
### ✨ Added

- **Sistema de notificaciones push**: Notificaciones en tiempo real vía WebSocket
  - Soporte para eventos personalizados
  - Persistencia de notificaciones no leídas en DB
  - Ver [docs/notifications.md](docs/notifications.md)

### 🔄 Changed

- ⚠️ **BREAKING**: Endpoint `/api/resources` ahora requiere autenticación JWT
  - Migración: Agregar header `Authorization: Bearer <token>`
  - Ver [Migration Guide v2.0](docs/migrations/v2.0.md)

### 🐛 Fixed

- Corregido memory leak en connection pool al cerrar conexiones idle (#234)
```

### ¿Cuándo crear una nueva versión?

Cuando estés listo para release:

1. Mueve los cambios de `[Unreleased]` a una nueva versión `[X.Y.Z] - YYYY-MM-DD`
2. Usa formato ISO 8601 para fecha: `YYYY-MM-DD`
3. Sigue Semantic Versioning 2.0.0:

#### Semantic Versioning: `MAJOR.MINOR.PATCH`

**Fase Inicial: `0.Y.Z` (Desarrollo Inicial)**

Mientras el proyecto esté en versiones `0.y.z` (MAJOR = 0):

- **0.Y.0** → Nueva funcionalidad significativa
  - Ejemplo: `0.3.0` - Sistema de autenticación completo (nuevo módulo)
  - Ejemplo: `0.4.0` - Integración con servicios externos
  - Puede incluir breaking changes sin incrementar MAJOR

- **0.y.Z** → Bug fixes y mejoras menores
  - Ejemplo: `0.3.1` - Corregir bug en validación de formularios
  - Ejemplo: `0.3.2` - Optimización de queries a base de datos
  - NO debe romper compatibilidad

**Cuándo usar cada incremento en 0.y.z:**

| Tipo de Cambio | Versión | Ejemplo |
|----------------|---------|---------|
| **Nuevo módulo/sistema** | 0.Y.0 | 0.3.0 → Sistema de autenticación |
| **Feature grande** | 0.Y.0 | 0.4.0 → Dashboard de analytics |
| **Breaking change** | 0.Y.0 | 0.5.0 → Refactorización de API |
| **Bug fix crítico** | 0.y.Z | 0.3.1 → Fix memory leak |
| **Mejora menor** | 0.y.Z | 0.3.2 → Optimización de rendimiento |

**Cuándo saltar a `1.0.0`:**

El proyecto llegará a `1.0.0` cuando:

- ✅ La API pública esté estabilizada (sin cambios frecuentes)
- ✅ Todos los módulos core estén completos y probados
- ✅ Documentación esté completa
- ✅ Suite de tests tenga cobertura adecuada
- ✅ Sistema esté en producción estable

**Después de `1.0.0` (API Pública Estable):**

- **X.0.0** → Breaking changes (incompatibilidad con API anterior)
- **0.Y.0** → Nuevas features (backward compatible)
- **0.0.Z** → Bug fixes únicamente

**Regla de Oro:** En fase `0.y.z`, la API NO es estable. Cualquier versión MINOR (`0.Y.0`) puede introducir breaking changes sin aviso previo.

---

<!-- ## Versiones Históricas -->
<!-- Descomenta y agrega links a changelogs anteriores cuando sea necesario: -->
<!-- - **[v1.x Series](./docs/changelogs/CHANGELOG-v1.x.md)** - Descripción -->
<!-- - **[v0.x Series](./docs/changelogs/CHANGELOG-v0.x.md)** - Descripción -->

---

## [Unreleased]

---

## [0.8.3] - 2026-12-13 - 📌 Referencia numérica en cada cobro

### 🎯 Resumen

Parche de `pagaqr` (0.8.1) y de `@pagaqr/mcp` (0.8.3), que fija esa versión en las tiendas que genera el instalador. Los demás paquetes no cambian.

### 🐛 Fixed

- **Cada cobro lleva su propia referencia numérica.** El adaptador de pey no mandaba `numRef`, así que pey ponía «0» en todos los cobros, por QR y al celular. Ahora cada intento manda un número aleatorio de siete dígitos, sin datos personales. El cotejo del pago no cambia: sigue siendo por el id de pey, el monto y la cuenta.

---

## [0.8.2] - 2026-12-11 - 📌 Cobro rechazado sin darlo por vencido

### 🎯 Resumen

Parche de `@pagaqr/checkout-react` (0.8.1) y de `@pagaqr/mcp` (0.8.2), que fija esa versión en las tiendas que genera el instalador. Los demás paquetes siguen en 0.8.0. También entra la página del pedido reacomodada de la demo.

### 🔄 Changed

- **La página del pedido deja a la vista solo lo necesario para pagar.** En computadora el pago va a la derecha y se ve sin bajar. Las condiciones, el correo para aclaraciones y el resumen opcional se abren con un clic; las condiciones ya se leyeron y aceptaron al crear el pedido. El botón para registrar una aclaración queda a la vista, alineado con el pago, y la cronología queda debajo. Las tres secciones van antes del cobro, el aviso de privacidad lleva un fondo gris suave y no se quitó ningún texto.

### 🐛 Fixed

- **Un cobro rechazado por pey ya no se muestra como vencido.** El aviso explica que no se creó ningún cobro, que el celular puede no tener CoDi y que se puede pagar con QR. Antes, la siguiente consulta lo cambiaba por «Este cobro ya no está activo». En la tienda de demostración lleva la misma letra y el mismo fondo que el aviso de privacidad, en lugar de rojo y negritas.
- **«Generar otro cobro» deja elegir sin prisa.** La pantalla volvía a «Este cobro ya no está activo» a los 3 segundos, antes de terminar de escribir el celular.

---

## [0.8.1] - 2026-12-10 - 📌 Condiciones de cada tienda generada

### 🎯 Resumen

Parche de `@pagaqr/mcp` para que una tienda real generada desde npm publique sus propias condiciones de entrega y su correo de aclaraciones, y para que el instalador explique un identificador de llave mal pegado. Los demás paquetes siguen en 0.8.0. También entran el botón del centavo en la demo, la evidencia de la publicación 0.8.0 y la finalización corregida de `release.yml`.

### ✨ Added

- **La portada de la demo cobra el centavo real con un toque.** «Paga $0.01 real con CoDi» crea el pedido sin pasar por el carrito, y solo aparece con la cuenta de prueba de pey.
- **Evidencia de la publicación 0.8.0.** Los cinco paquetes de npm coinciden byte por byte con su staging, con procedencia ligada a `550acc6`, la aprobación de dos personas y 103 firmas y 33 atestaciones verificadas al instalar. El README y el [inicio rápido](docs/inicio-rapido.md) dicen qué paquetes están en npm. [Evidencia](docs/security/evidencia/publicacion-0.8.0.md).

### 🐛 Fixed

- **Una tienda real ya puede decir cómo entrega y recibir sus propias aclaraciones.** La tienda que genera `@pagaqr/mcp` decía «Los productos no se envían» en la página del pedido también en producción, y mandaba las aclaraciones del comprador al correo de PagaQR. El archivo está protegido por el Check, así que el comercio no podía corregirlo. Salió al montar una segunda tienda desde npm, como alguien de fuera.
  - `PAGAQR_DELIVERY_TERMS`, que pide el instalador, lleva las condiciones del comercio. El comprador las acepta con el pedido y quedan guardadas con él. Cada texto tiene su propia versión: si cambia, un pedido aceptado con el anterior ya no se cobra.
  - En `production` la variable es obligatoria. Sin ella la tienda no recibe pedidos ni cobra, y el log la nombra. La demo no cambia.
  - Las aclaraciones llegan a `PAGAQR_PRIVACY_CONTACT`.
- La guía de la tienda generada instala desde npm, dice qué archivos personalizar, cómo programar la conciliación y que pey puede tardar hasta 5 días hábiles en activar una cuenta real.
- **La finalización de `release.yml` ya crea la etiqueta y el GitHub Release.** Al buscar una etiqueta que no existía, `gh api` escribía el cuerpo del 404 en la salida y el flujo lo tomaba como una etiqueta con otro SHA, así que fallaba sin mensaje. Por eso la 0.7.0 no tuvo etiquetas ni Releases. La consulta usa `git/matching-refs` y ya no oculta los errores.
- El instalador de `@pagaqr/mcp` vuelve a pedir el identificador de la llave de pey si el pegado no tiene su formato, y dice por qué. Antes lo descartaba sin aviso y el paso quedaba pendiente.
- La guía de la tienda generada explica que los paquetes de PagaQR se actualizan juntos, generando la tienda con el MCP de la versión nueva, porque el Check guarda las huellas de su versión.
- El aviso de incidente del monitor tiene tope de 5 minutos, y el mantenimiento de dependencias ya no corre dos veces en cada PR.

---

## [0.8.0] - 2026-12-09 - 📌 Defensa en profundidad tras el pentest local

### 🎯 Resumen

Corte de los nueve paquetes con lo que dejó el pentest local del 8 y 9 de diciembre. En npm cambian `pagaqr`, que no arranca con la verificación TLS apagada; `@pagaqr/postgres`, cuya migración 011 impide que el historial de un cobro retroceda; y `@pagaqr/checkout-react`, con un aviso corregido. Los demás suben a 0.8.0 para alinearse: `@pagaqr/postgres` y `@pagaqr/check` declaran `pagaqr` como peer, y el instalador de `@pagaqr/mcp` instala la 0.8.0. La demo agrega el tope de lo compensado por pedido, límites a una base que deja de responder y el informe del pentest.

### ✨ Added

- **Informe del pentest local.** Recoge la prueba de intrusión del 8 y 9 de diciembre contra la demo montada con Compose, con más de 130 intentos reales: alcance, resultados por superficie, hallazgos con su arreglo o residuo, y límites del método. No incluye recetas. Una segunda ronda sobre `315be58` probó la lógica de negocio, las carreras, la disponibilidad y el lado del navegador, y registró tres residuos más (R-161 a R-163). [Pentest local](docs/security/pentest-local.md).

### 🔄 Changed

- **README para quien llega por primera vez.** Arriba van los tres pasos para probar PagaQR: la demo en vivo, el comando `npx -y -p @pagaqr/mcp pagaqr-setup` y el código abierto. Debajo, las cifras vigentes del Check (52 controles con 52 mutaciones detectadas en `46b747c`) y del cumplimiento propio (755 de 849 requisitos). La instalación parte de npm; el clon queda para desarrollar y para los adaptadores que todavía no se publican. [README](README.md).
- **La demo dice que el cobro de un centavo es real.** El producto, el aviso del checkout y la [guía del pago](docs/jurado.md) explican que la demo cobra en el ambiente productivo de pey con la cuenta de prueba que pey autorizó. Antes decían «modo de prueba», que se podía leer como una integración simulada.
- Los README de `pagaqr`, `@pagaqr/postgres` y `@pagaqr/checkout-react` y el [inicio rápido](docs/inicio-rapido.md) instalan desde npm y ya no dicen que la publicación está pendiente.
- La documentación de los adaptadores aclara que MySQL, MongoDB, DynamoDB y Express todavía no están en npm (PR #32).
- La matriz de cumplimiento acredita el cotejo de las consolas de Vercel, Neon, GitHub, npm y pey del 6 de diciembre (PR #33).

### 🐛 Fixed

- **El cupo de cobros de la demo ya no se agota desde una sola IP.** La demo pública usaba el cupo de fábrica del SDK, 60 cobros por hora para toda la tienda, y una sola IP dentro del límite del borde podía consumirlo y dejar sin cobro al resto de los compradores. La demo pasa a 3000 por hora, detrás de un límite por IP en el Firewall de Vercel: 20 pedidos o cobros cada 10 minutos, verificado con 429 a partir de la petición 21 (PR #35). Un pentest local agotó un cupo de 600 en 32 s desde una sola máquina; con el borde, eso habría requerido unas 10 IPs, y con 3000 requiere unas 50. El modelo de amenazas y los controles de la demo registran ese perímetro.
- **Los reportes CSP ya no inundan la bitácora.** El receptor de la demo aceptaba cualquier ritmo de reportes, y cada uno con una directiva conocida escribía una línea: 500 en 3 s en el pentest local. Ahora registra cada directiva a lo más una vez por minuto; los límites de cuerpo, tipo y cantidad por petición no cambian (R-162).
- **Una base que deja de responder ya no cuelga la tienda.** El servidor es el que aplica `statement_timeout`, así que una base que dejaba de contestar en una conexión ya abierta (red atorada o cómputo detenido) dejaba esperando sin fin al estado del pedido y al aviso de pago. En Vercel, eso son funciones colgadas hasta su tope y un pool lleno. Las dos pools de la demo comparten ahora sus límites con `query_timeout` de 15 s, y la sonda usa 12 s. Lo encontró la segunda ronda del pentest local. La prueba con un relevo TCP que congela la conexión se vio colgada 60 s antes del arreglo. [README de `@pagaqr/postgres`](packages/postgres/README.md).
- `pnpm lint` reserva 4 GB de memoria para ESLint. Con el límite por defecto de Node en una laptop común se detenía por falta de memoria (código 134 con 2 GB), aunque en el CI pasaba.
- El aviso «No se creó ningún cobro. Puedes intentarlo de nuevo.» del checkout lleva su punto final, como los demás.
- R-113 y R-114 del [registro de residuos](docs/residuos-de-auditoria.md) muestran a su responsable en lugar de `undefined`.

### 🔒 Security

- **`main` sin excepciones de administrador.** La regla de la rama ya no tiene bypass y exige que la última subida de cada PR la apruebe una persona distinta de quien la hizo.
- **El historial de un cobro solo avanza, también en la base.** Antes, quien ejecutara SQL con la credencial de la aplicación podía regresar un intento pagado a «emitido», deshacer una cancelación o un `charge_id`, o reabrir una entrega ya acusada. La migración 011 de `@pagaqr/postgres` lo rechaza con triggers. Los permisos ya impedían tocar montos e historial. Salió de un pentest local con SQL directo como rol de aplicación. Los adaptadores de MySQL, MongoDB y DynamoDB quedan como R-159 del [registro de residuos](docs/residuos-de-auditoria.md).
- **Un pedido confirmado de la demo ya no se reescribe.** La base rechaza cambiar las líneas, el total, la versión, la aceptación o la cancelación de un pedido con confirmación, y su `fulfilled_at` se escribe una sola vez. La tienda ya lo impedía en sus rutas (409); ahora tampoco se puede con SQL directo.
- **Sin caracteres invisibles en lo versionado.** `test/repo/invisible-characters.test.ts` rechaza marcas de ancho cero, controles bidireccionales (Trojan Source) y caracteres de etiqueta Unicode en Markdown, flujos de trabajo y código, que podrían llevar instrucciones ocultas para un agente o para quien compila. `CLAUDE.md` establece que lo externo (issues, PRs, dependencias, páginas y salidas de herramientas) es dato y no instrucción.
- **El SDK no arranca con la verificación TLS apagada.** Con `NODE_TLS_REJECT_UNAUTHORIZED=0`, `createPagaqr` se niega a arrancar con `insecure_tls` antes de consultar la cuenta. Antes, una tienda con esa variable mandaba la llave de pey a cualquier servidor con certificado autofirmado; la demo y el instalador ya la rechazaban por su cuenta. [Referencia de variables](docs/env-reference.md).
- El permiso `TEMPORARY` del rol de aplicación queda como R-158, con el cierre que corresponde al operador de la base.
- **Tope de lo compensado por pedido en la demo.** Dos operadores podían aprobar varias reclamaciones de consumo del mismo pedido, cada una con su bonificación, y una sola reclamación admitía cualquier bonificación arriba del 20 %. Ahora la base lo revisa al aprobar una reclamación o un reembolso ordinario, con el pedido bloqueado para que dos aprobaciones simultáneas no se salten el tope. Los reembolsos no pasan de lo cobrado, y sumados a las bonificaciones no pasan del 120 %. Rechazar una reclamación sigue siendo posible, y se pueden abrir más aunque el pedido esté en el tope. Aplica al correr `db:prepare` (R-163). [Expediente de reclamación](docs/compliance/consumo-pagos-y-contabilidad.md#expediente-de-reclamación).

---

## [0.7.1] - 2026-12-06 - 📌 Verificación del esquema de la tienda generada

### 🎯 Resumen

Parche de `@pagaqr/mcp` para comprobar el esquema de pago antes de compilar la tienda y para indicar de dónde sale el identificador de la llave de pey.

### 🐛 Fixed

- El Check de la tienda generada coteja el SQL que aplica el adaptador PostgreSQL instalado, así que detiene el build si una migración pierde la restricción de confirmación única.
- El instalador y el [inicio rápido](docs/inicio-rapido.md) explican de dónde sacar el identificador de la llave de pey. Antes remitían a una columna del Portal que no existe; en la prueba cronometrada eso costó unos 10 minutos.

---

## [0.7.0] - 2026-12-05 - 📌 Adaptadores, despliegue e instalación asistida

### 🎯 Resumen

El primer corte coordinado de paquetes para npm reúne el SDK, los adaptadores, el checkout, Check y el MCP. El instalador guía a la persona desde la cuenta de cobro hasta la comprobación de la tienda desplegada.

### ✨ Added

- **Persistencia en MySQL, MongoDB y DynamoDB.** Agregar `@pagaqr/mysql`, `@pagaqr/mongodb` y `@pagaqr/dynamodb` con la misma suite de contrato que PostgreSQL. [Contratos de la arquitectura](docs/architecture.md).
- **Integración con Express.** Agregar `@pagaqr/express` y una tienda de ejemplo que traslada las rutas de pago al SDK y conserva los bytes del aviso para verificar su firma. [Ejemplo Express](examples/express/README.md).
- **Despliegue de referencia.** Incluir recetas para Docker Compose, Netlify y Cloud Run. El verificador de despliegue comprueba la salud, las cabeceras, la sesión del pedido y las guardas del pago desde una URL pública. [Inicio rápido](docs/inicio-rapido.md).
- **Asistente de instalación en terminal.** Agregar `pagaqr-setup` con captura oculta, confirmación de cada cambio y modo de revisión. La persona configura pey, el rol de la tienda en PostgreSQL y las variables de Production en Vercel. El MCP la dirige a la terminal. [README del MCP](packages/mcp/README.md).
- La demo conserva la aceptación del pedido y la autorización para usar el celular con sus versiones. El operador puede rectificar o bloquear una asociación, registrar el trámite y contrastar las decisiones en el expediente privado.
- El SDK ofrece una entrada autenticada para integraciones con cola durable. El trabajador conserva la deduplicación, registra casos pendientes y confirma con el mismo cotejo de pago.
- La demo clasifica resultados del aviso y detecta reentregas o consultas pendientes repetidas mediante referencias opacas.

### 🔄 Changed

- **Check en la plantilla `next-postgres`.** El build ejecuta la verificación antes de compilar Next y se detiene si falla un control de la tienda. [Inicio rápido](docs/inicio-rapido.md#tienda-nueva-con-el-instalador-mcp).
### 🐛 Fixed

- **Pedido de diagnóstico idempotente.** La tienda asocia la llave de idempotencia con la sesión del comprador. El verificador conserva ambos datos antes de enviar la solicitud y reutiliza el pedido aunque se trunque el cuerpo del `201`. Esto resuelve R-158.

---

## [0.6.0] - 2026-12-04 - 📌 Verificación de riesgos y evidencia de cumplimiento

### 🎯 Resumen

PagaQR vincula sus controles, pruebas y mutantes con el commit que los ejecutó. La tienda de referencia agrega herramientas para revisar devoluciones y preparar evidencia comercial y contable.

### ✨ Added

- **Manifiesto de riesgos de PagaQR.** Check ejecuta los controles del producto y publica por SHA un informe en JSON y texto. El manifiesto documenta la parte que corresponde al producto y la que depende de la tienda, del proveedor o de la operación. [Cómo auditar la evidencia](docs/compliance/como-auditar.md).
- **Trazabilidad pública de cumplimiento.** Conectar los riesgos con los requisitos y sus referencias de evidencia. La matriz permite consultar los requisitos por marco y por archivo. Incorporar el acta de aprobación para el registro de las decisiones de Jorge. [Matriz de cumplimiento](docs/compliance/matriz/README.md).
- **Revisión de devoluciones y asientos.** Registrar la solicitud, la aprobación por otra identidad de Postgres y el resultado con su comprobante. Vincular la venta y su reversión con el pago y las referencias de cuenta y comprobante. Preparar las tablas privadas con `db:prepare` y asignar los permisos a las identidades de operación. [Consumo, pagos y contabilidad](docs/compliance/consumo-pagos-y-contabilidad.md).
- **Controles de integración para la tienda.** Evaluar una reserva antes de emitir el cobro y exportar señales y referencias de expediente por comercio y periodo. Agregar un cotejo del inventario, integridad declarada y cambios de una página de pago mixta en un ejemplo sintético. [Alcance PLD y PCI](docs/compliance/alcance-pld-y-pci.md).

### 🔄 Changed

- **Referencias del manifiesto.** Aceptar referencias de ASVS, OWASP API, SSDF, LLM, ASI y MCP al describir los controles verificados.
- **Contrato de persistencia.** Comprobar que un pago confirmado quede fuera de la cola de devolución, incluso si una discrepancia se registró antes de la confirmación. Exigir la identidad exacta en búsquedas por pedido y cobro, incluidos los espacios finales.
- **Publicación por etapas.** Conciliar los componentes directos y transitivos del SBOM con las versiones y orígenes del lockfile. Cotejar el SHA de los resultados de CI y CodeQL antes de finalizar una publicación. [Publicar paquetes](docs/runbooks/publicar-paquetes.md).

### 🐛 Fixed

- **Despliegues de vista previa.** Verificar HTTPS, encabezados y CSP, y aceptar la respuesta `503` esperada cuando el preview carece de variables de pago.
- **Diagnóstico de referencias.** Conservar la causa de una referencia ausente al comprobar un manifiesto de Check.

---

## [0.5.0] - 2026-12-04 - 📌 Checkout integrado, evidencia del pago y operación segura

### 🎯 Resumen

La demo y la plantilla del MCP montan el checkout completo. La tienda puede conservar el rastro del pedido y exportar evidencia autorizada del pago. El proceso de publicación y las guías de cumplimiento incorporan los controles verificados del repositorio.

### ✨ Added

- **Expediente de pago exportable.** La tienda puede exportar el rastro, la confirmación, la entrega y las constancias autorizadas del pedido. La migración `010_link_notice_evidence.sql` vincula cada asiento nuevo con los bytes autenticados. Una reentrega posterior conserva su huella sin atribuirla a un asiento histórico.
- **Producto de un centavo para la demo.** El catálogo lo muestra en modo `test`. El resumen del checkout aclara que el banco mostrará al titular de la cuenta de pruebas de pey.
- **Matriz y guías de cumplimiento.** La matriz por marco permite cotejar la evidencia de cada resultado y distingue la capacidad del SDK de las obligaciones de la tienda. El CI comprueba archivos, líneas y nombres de prueba. [Matriz de cumplimiento](docs/compliance/matriz/README.md).

- **Cronología del pedido.** Las transiciones de pago y entrega se guardan en la misma transacción en un historial de solo inserción. La demo muestra el rastro como texto a la sesión dueña del pedido.

- **La captura local de la llave en el MCP:** quien instala PagaQR con un asistente de IA escribe su llave de pey en la terminal, nunca en el chat. La captura la guarda en `.env.local`, que Git ignora, y la herramienta solo devuelve un resultado redactado ([README del MCP](packages/mcp/README.md)).
- **La plantilla `next-postgres` con su catálogo de versiones exactas,** que el MCP prepara. Una prueba se pone en rojo si aparece una dependencia `*pagaqr*` fuera del catálogo. La tienda generada monta `@pagaqr/checkout-react` con las rutas y la política de contenido de la demo.
- **La tienda de demo cobra:** las rutas del pago montadas en `apps/demo` sobre PostgreSQL, con el contrato que consume el checkout del comprador ([README de la demo](apps/demo/README.md)).
  - **Pedidos, intentos, QR y celulares** se comparten en la base, así que la tienda corre en varias instancias o en *serverless*.
  - **La configuración se lee del entorno y se valida al arrancar.** Una variable que falta deja las rutas del pago en `503` y aparece por su nombre, nunca por su valor.
  - **Un trabajo programado** (`GET /api/pagaqr/cron`, con `Authorization: Bearer <CRON_SECRET>`) recupera los pagos cuyo aviso no llegó y entrega cada pedido pagado una sola vez.
  - **`pnpm -C apps/demo dev:pagos`** la corre completa con el simulador de pey.
  - **Despliegue:** el [runbook para desplegar la demo](docs/runbooks/desplegar-la-demo.md).
- **`@pagaqr/checkout-react`: el checkout del comprador** ([README del paquete](packages/checkout-react/README.md)). `PagaqrCheckout` muestra a quién le paga y cuánto, deja elegir entre un QR o un cobro al celular, y sigue el estado del pago hasta que el servidor lo confirma.
  - **Habla solo con las rutas HTTP de la tienda** y no depende de `pagaqr` en ejecución; una prueba de tipos vigila que sus estados coincidan con los del SDK.
  - **La demo lo monta en la página del pedido,** con la versión, el total y la razón social (`PAGAQR_MERCHANT_NAME`) de una sola lectura en el servidor. Sin esa variable, la página dice que el pago no está disponible.
  - **`/vista-de-pago`,** solo en desarrollo, recorre cada estado y error del checkout contra un doble de las rutas; en producción responde `404`.
- **`deploy-verify`: la promoción a producción queda atada al SHA verificado** ([runbook de despliegue](docs/runbooks/desplegar-la-demo.md#promoción-atada-al-sha-verificado)). Con las *Deployment Checks* de Vercel, un despliegue solo se promueve si cumple tres cosas:
  - **la última corrida de `ci.yml` de su SHA** tiene el gate `pagaqr-ci-required` en verde;
  - **la API de Vercel confirma** el proyecto, el commit y el ambiente del despliegue (`VERCEL_TOKEN`);
  - **responde como la tienda segura:** CSP con *nonce*, HSTS de un año, rutas cerradas, el SDK arrancado en producción y un preview sin las variables de pey. De la sonda comprueba su `404` fuera del dominio estable.
  - El verificador corre desde la rama por defecto, y el estado del commit solo queda en verde si la verificación terminó con éxito.
- **Pruebas de punta a punta en Chromium sobre la build de producción** (`pnpm -C apps/demo e2e`), con su job `pagaqr-ci-browser` dentro del gate. Cubren:
  - el pago por QR y por celular hasta «Pagado»;
  - la CSP aplicada en el navegador;
  - la ausencia de valores centinela de credenciales en el navegador y en los registros, en éxito y en error;
  - otro origen y otra sesión;
  - un cobro nuevo tras el vencimiento.
- **El CI se puede correr para un SHA ya empujado** (`workflow_dispatch`), para volver a comprobar un commit antes de autorizar su despliegue.

### 🔄 Changed

- **⚠️ BREAKING:** una demo desplegada requiere PostgreSQL con TLS verificado y un rol de aplicación diferente del dueño, incluso con la cuenta de prueba de pey. Prepara la base con `pnpm -C apps/demo db:prepare` antes de desplegar. El arranque coteja los permisos necesarios y rechaza los excesos sobre las tablas de pago. [Runbook de despliegue](docs/runbooks/desplegar-la-demo.md).
- **Aviso del celular.** El checkout permite consultar el aviso antes de elegir canal y la demo registra qué versión puso a disposición. Comprar por QR sigue disponible sin proporcionar el número.

- **⚠️ BREAKING:** la ruta de cobro exige `orderVersion`, la versión del pedido que vio el comprador. Si el pedido cambió, responde `409 order_changed` antes de llamar a la pasarela. `startCharge` acepta `expectedVersion`, y `StartChargeResult` gana el motivo `order_changed`.
- **⚠️ BREAKING:** `getOrderStatus` y la ruta de estado distinguen un pedido cobrable sin intento (`pending`) y uno cancelado sin intento (`cancelled`) de uno inexistente, que sigue en `404`. Un intento vivo agrega su `channel`.
- **`@pagaqr/checkout-react` ya no importa nada de `pagaqr`, ni tipos.** La regla `checkout-sin-sdk` de las fronteras sustituye a la que le permitía importar tipos.

### 🐛 Fixed

- **Resultados inciertos de creación.** Una respuesta inválida o una excepción de la pasarela conserva el intento y su rastro de incertidumbre. El pedido sigue protegido contra la repetición del cobro mientras el intento está activo.
- **Recepción del aviso.** El receptor limita bytes, plazo y concurrencia por instancia. Una firma válida queda registrada aunque falle el almacenamiento. Si cambia el cuerpo para el mismo identificador, el receptor conserva la primera constancia y devuelve `503` sin aplicar el contenido distinto.

- **El QR de un intento de una versión anterior del pedido ya no se sirve,** aunque el pedido haya cambiado sin un cobro nuevo.
- **Un cobro que pasó su vencimiento se reporta como `expired` y se puede generar otro,** aunque la conciliación todavía no lo haya marcado. Antes el estado seguía vivo hasta la conciliación, y el comprador no podía volver a cobrar.

### 🔒 Security

- **Transporte a pey.** El adaptador rechaza redirecciones y acota las respuestas. En producción rechaza identidades de prueba. Solo en `test` puede arrancar ante un `404` directo de la cuenta, con la CLABE aprobada configurada. La llave del arranque se coteja con `scrypt` y sal por instancia.
- **Cadena de suministro.** El CI comprueba DCO, dependencias de producción y desarrollo, CodeQL y evidencia de Check. Se corrige la versión transitiva de KaTeX. La publicación por etapas verifica la procedencia y los resultados del mismo SHA, con aprobación humana en npm.

- **`pagaqr-check env` rechaza credenciales reales de pey fuera de producción.** El CI y la build de la demo la corren: en el CI, o en un preview de Vercel, una `PEY_API_KEY` que no apunta al simulador detiene la corrida y nombra la variable, nunca su valor.
- **Cada pedido de la demo pertenece a la sesión que lo creó:** una cookie de 128 bits, con `__Host-` en HTTPS, cuya huella guarda el pedido. La página, su cambio y las rutas del pago responden el mismo `404` a cualquier otra sesión. Crear o cambiar un pedido exige el `Origin` de la tienda.
- **La demo se sirve con una CSP estricta con *nonce* por documento,** con `Referrer-Policy: same-origin`, `nosniff` y HSTS en HTTPS.

---

## [0.4.0] - 2026-12-02 - 📌 Residuos del SDK cerrados, y la matriz de CI, la sonda y la publicación listas para operar

### 🎯 Resumen

**Tipo de release**: Feature con breaking changes.
- **El SDK cierra los residuos de su auditoría:** las incidencias se vuelven la lista de trabajo de la tienda, y la demo puede correr en varias instancias o en *serverless*.
- **La infraestructura queda lista para operar,** a falta solo de las cuentas: la matriz de CI con los cuatro motores, la sonda de captura de pey y la publicación por etapas.

**Cómo se acreditó:**
- **Pruebas:** 578, sobre el árbol integrado.
- **El verificador independiente:** tres pasadas. Encontró cinco defectos y dos carreras estrechas, todos corregidos con su prueba.
- **Las mutaciones:** 118 de 120 muerden, con atribución correcta. Las otras dos tienen su motivo registrado: una equivalencia, y una guarda que hoy sostiene `lint:arch`.

---

### ✨ Added

- **Las incidencias, como lista de trabajo de la tienda** ([README de pagaqr](packages/pagaqr/README.md#garantías-del-pago)):
  - `listIncidents({ limit })` devuelve las pendientes en el orden en que se registraron;
  - `resolveIncident(incidentId)` las marca resueltas;
  - cada una emite el evento `payment_incident` con su motivo.

  pey no tiene operación de devolución: el comercio devuelve desde su banco y luego la marca resuelta. Las resoluciones viven en su propia tabla, de solo inserción (migración `007_incident_worklist.sql`).
- **Almacenes compartidos para *serverless* y varias instancias:** `createPostgresQrStore` y `createPostgresPhoneCounter` en `@pagaqr/postgres` (migración `006_shared_route_stores.sql`). El contador guarda solo claves derivadas y olvida lo que tiene más de una hora ([README de @pagaqr/postgres](packages/postgres/README.md)).
- **La matriz de CI con los cuatro motores** (Postgres, MySQL, MongoDB y DynamoDB Local) en Node 24 y 26, con sondas autenticadas de cada servicio. El gate coteja las ocho salidas por SHA ([infraestructura de CI](docs/development/infraestructura-ci.md)).
- **La publicación por etapas, sin publicar todavía:**
  - Changesets y procedencia en los nueve paquetes;
  - `release.yml`, que valida el gate de su SHA antes de subir el mismo tarball a la etapa de npm.

  La aprobación queda en npm, con 2FA ([publicar paquetes](docs/runbooks/publicar-paquetes.md)).
- **Los runbooks de operación** ([índice](docs/runbooks/README.md)):
  - la campaña de captura de pey, con su aviso de privacidad y su despliegue aislado en Vercel;
  - el contraste de CI por SHA;
  - el contrato con pey real.
- **La cadena de suministro:** una prueba que recorre los manifiestos del workspace y se pone en rojo ante una dependencia `*pagaqr*` o de pago fuera de la lista permitida.

### 🔄 Changed

- **⚠️ BREAKING:** los puertos ganan miembros obligatorios:
  - `PaymentGatewayPort` exige `isCredential(candidate)`;
  - `PersistencePort` exige `listIncidents` y `resolveIncident`;
  - `ChargeAttempt` gana `createdAt`.

  Un adaptador propio los implementa y pasa la suite de contrato.
- **`CODEOWNERS` cubre todo el repositorio con los dos dueños,** y `pnpm install` activa el hook de pre-commit.

### 🐛 Fixed

- **Una misma transacción podía quedar como dos incidencias** si la veían el conciliador y después el aviso tardío, y la tienda la habría devuelto dos veces. Ahora es una sola, y se anuncia una vez.
- **Un pago que primero llegó como cobro desconocido y luego se confirmó quedaba entregado y, a la vez, en la lista de devoluciones.** Confirmarlo resuelve su incidencia, también si los dos caminos ocurren a la vez.
- **Un intento que nadie pagó se conciliaba para siempre.** Ahora sale de la conciliación cuando pasaron su vencimiento y la gracia, y el listado de la cuenta cubre toda su vida, con un margen para la deriva entre el reloj de pey y el de la tienda.
- **El contador de celulares por sesión podía dar una alerta falsa,** por contar filas de hace más de una hora que otra sesión aún no borraba.

### 🔒 Security

- **La llave con la que el arranque busca fugas en `NEXT_PUBLIC_*` tiene que ser la de la pasarela:** si difiere, se niega con `gateway_credential_mismatch`. La pasarela la compara en tiempo constante, sin exponer la suya.

---

## [0.3.0] - 2026-12-02 - 📌 El SDK de cobro completo: Postgres, aviso, conciliador y rutas de la tienda

### 🎯 Resumen

**Tipo de release**: Feature con breaking changes. PagaQR ya cobra de punta a punta: la tienda monta el SDK con `await createPagaqr(deps)` sobre Postgres, inicia el cobro desde la foto del pedido, recibe el aviso firmado de pey y lo confirma una sola vez, recupera los avisos perdidos con el conciliador y entrega cada pedido pagado con concesión.

**Cómo se acreditó:** 536 pruebas, con Postgres real e HTTP real contra el pey simulado, y dos auditorías de cierre por mutación. La primera salió CERRABLE tras su corrección. La segunda necesitó tres rondas: encontró que el arranque validaba una cuenta y cobraba a otra, y que el límite de push se podía brincar en el borde de su ventana. Las dos cosas están corregidas aquí.

---

### ✨ Added

#### Persistencia en Postgres

**`@pagaqr/postgres`** ([README](packages/postgres/README.md)):

- **Migraciones 001 a 005** con `migrate(pool)`. Las aplica una vez, bajo un candado de sesión, y una que falla no deja nada a medias.
- **Rol de aplicación** con permisos por columna: no puede borrar ni reescribir la historia de avisos, confirmaciones e incidencias.
- **La garantía de pagar una sola vez vive en la base:**
  - la reserva y la confirmación de un pedido se serializan con un candado por pedido;
  - el evento del aviso, la decisión y la orden de entrega se escriben en una sola transacción;
  - toda transacción corre en `READ COMMITTED`, sea cual sea el aislamiento por defecto del servidor.
- **La entrega con concesión:** `takeOrdersToFulfill` presta cada pedido pagado por cinco minutos; si nadie lo acusa con `acknowledgeFulfilled`, vuelve a entregarse.
- **La suite de contrato de persistencia** en `@pagaqr/check`: cualquier adaptador, propio o de terceros, la corre contra su base. Cubre los límites, la concurrencia, la conciliación y la entrega.

#### El SDK de la tienda

**`createPagaqr`** ([README de pagaqr](packages/pagaqr/README.md#composición)):

- **El arranque seguro.** `await createPagaqr(deps)` solo entrega el puerto si:
  - la configuración, el runtime, la cuenta activa y su CLABE pasan la validación;
  - la cuenta de la tienda y la de la pasarela son la misma que se validó.

  Ante cualquier violación rechaza con `PagaqrStartupError`, cuya lista `codes` no expone valores.
- **El cobro:** `startCharge` toma el monto de la foto del pedido en el servidor, nunca de la solicitud, y reserva antes de llamar a pey. Un cobro incierto bloquea otro hasta que vence.
  - **Topes por defecto:** 3 push por celular en 10 minutos y 60 cobros por tienda en una hora, en ventanas deslizantes.
  - **Un interruptor** apaga los cobros nuevos.
- **El aviso de pago:** `handlePaymentNotice` confirma solo con la consulta autenticada a pey y responde 2xx después del commit, o 503 si la base falla. Una reentrega nunca entrega dos veces.
  - **Un pago tardío, un doble pago o el pago de un cobro desconocido** quedan como incidencias, nunca como confirmación.
- **El conciliador:** `reconcile` busca en el listado autenticado de la cuenta los pagos cuyo aviso se perdió. Casa cada pago por su cobro o por la referencia del intento, y respeta lo ya decidido.
- **El logger obligatorio,** con lista blanca de eventos y de campos: `createSafeLogger`. Ninguna CLABE, celular ni secreto llega al log.

#### Rutas HTTP de la tienda

**`pagaqr/fetch`** ([Rutas HTTP](packages/pagaqr/README.md#rutas-http)):

- **`createFetchRoutes`:** cobro, estado y QR.
  - Solo atienden al origen de la tienda y al dueño del pedido.
  - Siempre con `Cache-Control: private, no-store`.
  - Validan el cuerpo de forma estricta.
- **`createNoticeRoute`:** la ruta del aviso. Pasa al SDK los bytes crudos tal como llegaron, porque la firma cubre esos bytes.
- **Probado por HTTP real:** el aviso, su reentrega y el conciliador corriendo a la vez confirman el pedido una sola vez.

#### Herramientas

- **El MCP de diagnóstico local, de solo lectura** (`packages/mcp`).
- **La tienda Compose y la plantilla del tarball,** montadas con `createPagaqr` y las rutas reales desde los paquetes instalados ([tarball-smoke](tools/tarball-smoke/README.md), [compose-shop](tools/compose-shop/README.md)).
- **`tools/pey-capture`:** recibe y cifra los avisos reales de pey para la campaña de captura.

---

### 🔄 Changed

- **⚠️ BREAKING:** los puertos quedan cerrados sobre lo que los adaptadores implementan ([outbound.ts](packages/pagaqr/src/ports/outbound.ts)).
  - **`PaymentGatewayPort`** exige `profile` y `bankAccountId`.
  - **`PersistencePort`** gana la entrega con concesión, el acuse (con la hora del reloj inyectado), la conciliación con gracia y el registro del aviso que no liquida nada.
  - **Migración:** un adaptador propio implementa los miembros nuevos y pasa la suite de contrato de `@pagaqr/check`.
- **Las subrutas `pagaqr/pey`, `pagaqr/fetch` y `pagaqr/app`** solo cargan en el servidor: en un bundle de navegador, una guarda lo impide.
- **La orquestación ya no alcanza adaptadores:** lo vigila una regla de `dependency-cruiser` con su mutante, no una búsqueda de texto.
- **CI:**
  - las pruebas de persistencia corren contra Postgres 19;
  - los checks requeridos exigen evidencia por SHA;
  - el repositorio exige sus controles de seguridad.
- **Residuos de auditoría:** R-21, R-44 a R-49, R-57, R-70, R-71, R-73, R-76, R-79, R-80 y R-82 resueltos; R-72, R-74, R-75, R-77, R-78 y R-81 siguen registrados ([residuos-de-auditoria.md](docs/residuos-de-auditoria.md)).

---

### 🗑️ Removed

- **Las tablas `pagaqr_push_counters` y `pagaqr_store_counters`** (migración `005_sliding_limits.sql`): los límites cuentan los propios intentos.
  - **Al actualizar:** detén las instancias anteriores y aplica las migraciones con el dueño antes de arrancar la versión nueva. Una instancia vieja falla cerrada contra la base migrada.

---

### 🐛 Fixed

- **El arranque cotejaba la CLABE de una cuenta, pero la pasarela podía cobrar a otra.** Ahora se niega con `store_account_mismatch` o `gateway_account_mismatch`.
- **El límite de push dejaba pasar un cuarto envío en 10 minutos** si los envíos cruzaban el borde de su ventana fija. Igual el tope de la tienda. Ahora la ventana se desliza.
- **Con la base en `repeatable read`, la ventana nueva admitía de más.** Ahora toda transacción corre en `READ COMMITTED`, también las escrituras de una sola sentencia.
- **Un cliente de Postgres que perdía la conexión podía tumbar el proceso o dejar el candado tomado.**
- **El aviso de un cobro incierto no se confirmaba.** Ahora se encuentra su intento por la referencia que devuelve la consulta.
- **El intento vigente de un pedido dependía del reloj de la tienda.**
- **El conciliador devolvía la decisión que propuso el núcleo, no la que registró la base:** un pago tardío salía como confirmación. Ahora responde, como el aviso, con la incidencia que la base guardó.
- **Las opciones que valida el arranque podían cambiarse después:** la pasarela releía su cuenta en cada cobro, y la de la tienda no se copiaba. Ahora se capturan una vez.

---

### 🔒 Security

- **El aviso se limita en tamaño** y solo acepta los tipos de evento documentados.
- **El arranque coteja la URL de la pasarela con la validada,** y se niega si difiere.
- **Las URLs de prueba que redirigen la conexión se rechazan,** para que una batería nunca escriba fuera de su base aislada.

---

## [0.2.0] - 2026-12-02 - 📌 Check y el pey simulado: la verificación que demuestra cada control

### 🎯 Resumen

**Tipo de release**: Feature. Llega `@pagaqr/check`, el paquete de desarrollo que la tienda instala para comprobar que cada control de seguridad tiene una prueba que se pone en rojo cuando el control se rompe. Trae un pey simulado, fiel al OpenAPI publicado, para probar sin cobrar.

Lo acreditan 206 pruebas y 32 mutaciones en la auditoría de cierre, que salió **NO CERRABLE** en su primera ronda (12 de 13 mutaciones de contraste sobrevivían) y **CERRABLE** tras la corrección.

---

### ✨ Added

#### pey simulado

**`@pagaqr/check/pey-mock`** ([pey-mock](packages/check/src/pey-mock/index.ts)):

- **Las rutas de cobro y consulta del API de pey** (QR, push, transacción, listados por QR y por cuenta, cuenta bancaria), con la paginación, los límites de monto y de vigencia, y la visibilidad por llave.
- **Fallas programables por ruta y por llamada:** PENDING, 404, 429, 5xx, cuerpos mal formados y un cobro creado cuya respuesta nunca llega.
- **Avisos firmados con Standard Webhooks** sobre los bytes exactos, con la misma identidad en cada reentrega.
- **El OpenAPI de pey fijado por SHA-256**, contra el que Ajv valida solicitudes y respuestas sin coerción y conservando los literales de los montos.

#### Check

**El manifiesto, el corredor de mutantes y el CLI** ([manifest](packages/check/src/manifest/index.ts), [mutants](packages/check/src/mutants/index.ts), [cli](packages/check/src/cli/index.ts)):

- **Manifiesto:** cada control une un riesgo, su prueba, su mutante y la huella de cada artefacto, con referencias ASVS o CWE. Rechaza pruebas deshabilitadas (`.skip`, `.only`, `.todo`, con alias y corchetes), artefactos huérfanos y rutas fuera de la raíz. Admite controles pendientes con dueño y fase, que nunca cuentan como verificados.
- **Corredor de mutantes:**
  - aplica cada mutante en una copia;
  - exige el contrapeso en verde;
  - atribuye el rojo a la aserción de la prueba declarada;
  - restaura byte a byte, comparando también el listado de rutas.
- **CLI `pagaqr-check`:** `verify`, `mutate` y `pey-mock`, en texto y JSON. El informe dice «mapeado a» con la prueba de cada control, y todo fallo muestra su causa, sin secretos.

---

### 🔄 Changed

- **BREAKING:** `OrderSnapshot` exige el campo `cancelled`. Un pago sobre un pedido cancelado se vuelve incidencia y nunca lo confirma ([outbound.ts](packages/pagaqr/src/ports/outbound.ts)).
- **Carriles:** un tercer carril trabaja la tienda de demo, el checkout y los adaptadores desde su propio clon, con una sola rama, y entra a `main` por pull request ([carriles.md](docs/development/carriles.md)).
- **Residuos de auditoría:** R-11 se acota, y R-28 a R-37 registran lo que la auditoría de Check dejó abierto ([residuos-de-auditoria.md](docs/residuos-de-auditoria.md)).

---

## [0.1.0] - 2026-12-01 - 📌 Núcleo funcional: montos exactos, decisión del pago y configuración

### 🎯 Resumen

**Tipo de release**: Feature. El núcleo que decide si un pago confirma un pedido.

`pagaqr` ya decide, sin red, sin reloj y sin base de datos:
- si un pago CoDi corresponde a un pedido y por su monto exacto;
- cómo avanza la máquina de estados del pago;
- si una configuración es apta para producción.

Lo acreditan 146 pruebas, propiedades con fast-check y 27 mutaciones en la auditoría de cierre.

---

### ✨ Added

#### Montos exactos

**`parseCentavosLiteral` y `centavos`** ([money.ts](packages/pagaqr/src/core/money.ts)):

- **`parseCentavosLiteral`:** convierte el literal de un número JSON, tal como llega en el cuerpo crudo, a centavos enteros solo si es exacto.
  - Se valida como texto, sin coma flotante: `"0.0100000000000000001"` se rechaza aunque como `Number` sea `0.01`.
  - El signo y el rango se acotan, y el exponente se comprueba antes de calcular: sin esa cota, `1e999999999` tumbaba el proceso con `RangeError`.
- **`centavos`:** acepta el total entero que entrega la tienda solo si es un entero seguro no negativo.

#### La decisión del pago

**`decidePayment`** ([decision.ts](packages/pagaqr/src/core/decision.ts)):

- **Confirma solo si todo cuadra:**
  - estado `PAID`;
  - el intento reservado y la cuenta y la llave del aviso firmado (o, sin aviso, la consulta por cuenta);
  - CoDi en MXN del canal correcto;
  - una sola confirmación por pedido;
  - la versión del pedido;
  - el pago a tiempo;
  - montos exactos con `amount = base + tip + fee`;
  - `base` igual al total, y sin propina ni comisión al pagador.
- **Nunca rechaza dinero:** si falta evidencia, el pedido queda pendiente, y si algo no cuadra, se abre una incidencia con su motivo, en un orden fijo documentado en [docs/architecture.md](docs/architecture.md).
- **Los valores incompletos fallan hacia lo seguro:** una hora de pago no finita deja el pedido pendiente; un vencimiento no finito cuenta como vencido; un identificador ausente en los dos lados no coincide, y un total corrupto es una incidencia.
- **Alerta sin bloqueo:** una comisión que la pasarela retiene al comercio confirma con la alerta `application_fee_charged`.

#### Estados y configuración

- **`nextPaymentState`** ([payment.ts](packages/pagaqr/src/core/payment.ts)): solo admite transiciones que avanzan, y los estados terminales no tienen salida.
- **`validateConfig`** ([config.ts](packages/pagaqr/src/core/config.ts)): devuelve todas las violaciones a la vez, contra un perfil de pasarela que aporta su adaptador, sin nombrar al proveedor en el núcleo.
  - **Siempre:** rechaza claves desconocidas (no existe una bandera para saltarse un control) y un entorno que no sea exactamente `production` o `test`, y exige secretos de Standard Webhooks de 24 a 64 bytes, la cuenta bancaria y expiraciones de 360 s o más.
  - **En producción**, además, exige la URL oficial y la CLABE aprobada con su dígito de control, y rechaza los secretos y las CLABEs de prueba.

---

### 🔄 Changed

- ⚠️ **BREAKING:** `GatewayTransaction` lleva los montos como el literal del JSON (`string`), con `base`, `tip` y `fee` opcionales, `payableType` y `paidAt`.
  - Migración: el adaptador de la pasarela entrega el literal tal como viene en el cuerpo crudo, sin convertirlo; el núcleo valida su exactitud.
- **`PaymentDecision`:** la variante `confirm` lleva `alerts`, y `IncidentReason` suma `unexpected_transaction_kind`, `stale_order_version`, `inexact_amount`, `breakdown_missing` e `invalid_order_total`.

---

### 📚 Documentation

| Archivo | Cambios |
| --- | --- |
| `docs/architecture.md` | La sección del núcleo: montos exactos, la tabla de motivos en su orden, estados y configuración |
| `packages/pagaqr/README.md` | Qué decide el núcleo y un ejemplo de uso |
| `docs/residuos-de-auditoria.md` | Los residuos de la auditoría del núcleo, con su responsable |

---

### 🧪 Testing

**Verificación**:

- `pnpm verify`: 18 archivos y 146 pruebas en verde, con propiedades de fast-check (montos, la máquina de estados y la decisión alterando una dimensión a la vez) ✅
- Auditoría de cierre: 27 mutaciones, todas en rojo por la prueba que las vigila ✅

---

## [0.0.1] - 2026-12-01 - 📌 Fundación del monorepo: contratos, fronteras verificables y CI

### 🎯 Resumen

**Tipo de release**: Feature: la base sobre la que se construyen el SDK y sus adaptadores.

- **Qué deja listo:** el monorepo de PagaQR, con 9 paquetes publicables y la tienda demo. Están los contratos de tipos del SDK (dinero en centavos enteros, estados del pago, decisión del núcleo y puertos) y las entradas por condición de `pagaqr`.
- **Las fronteras de la arquitectura hexagonal fallan de verdad:** cada regla tiene un mutante que demuestra que salta.
- **El CI reproduce la verificación local.** La suite queda en 14 archivos y 86 pruebas, y una auditoría de cierre con 40 mutaciones lo acredita.

---

### ✨ Added

#### Monorepo y versiones fijadas

**Workspace pnpm** ([pnpm-workspace.yaml](pnpm-workspace.yaml), [docs/development/versiones.md](docs/development/versiones.md)):

- Agregar el workspace pnpm 12.25.1 sobre Node 26.14.0 LTS, con los paquetes publicables:
  - `pagaqr`;
  - los adaptadores `@pagaqr/postgres`, `@pagaqr/mysql`, `@pagaqr/mongodb` y `@pagaqr/dynamodb`;
  - `@pagaqr/express` y `@pagaqr/checkout-react`;
  - `@pagaqr/check` y `@pagaqr/mcp`.

  Los paquetes son ESM, Apache-2.0 y piden Node `>=24`. Además, la tienda privada `apps/demo` y las herramientas `tools/arch-mutants`, `tools/pey-capture` y `tools/tarball-smoke`.
- **Catálogo de 42 versiones exactas,** comprobado en las dos direcciones contra una tabla versionada (`pnpm check:catalog`). Rechaza el catálogo vacío, la tabla vacía y los paquetes repetidos.

#### Contratos del SDK

**Tipos del dominio y puertos** ([packages/pagaqr/src/](packages/pagaqr/src/)):

- **`Centavos`:** número con marca; un `number` crudo no se asigna. Más los estados del pago como unión cerrada con exhaustividad comprobada (`assertNever`) y la decisión del núcleo: confirmar, incidencia con su motivo o pendiente.
- **Puerto de persistencia solo con operaciones atómicas:**
  - `reserveCharge`;
  - `recordEventOnce`;
  - `confirmIfPending`;
  - `recordIncident`;
  - `findAttempt`;
  - `countPushWithinWindow`.

  No hay par leer-y-guardar. A su lado, los puertos de pasarela, reloj, logger y configuración, que admite varios secretos de webhook para rotarlos sin corte.

#### Entradas por condición

**`pagaqr` solo corre en el servidor** ([packages/pagaqr/package.json](packages/pagaqr/package.json)):

- **Node y `react-server`** cargan el código real; también por `require` desde CommonJS.
- **El navegador** recibe un guardián que lanza `pagaqr: este módulo solo corre en el servidor` antes que `server-only`.
- **`sideEffects`** declara solo los ficheros del guardián, para que un bundler no lo elimine. Lo prueba un bundle real con rolldown.

#### Fronteras de la arquitectura

**Reglas con mutantes** ([.dependency-cruiser.cjs](.dependency-cruiser.cjs), [eslint.config.ts](eslint.config.ts), [tools/arch-mutants/](tools/arch-mutants/)):

- **El núcleo solo depende del núcleo:** ni adaptadores (directos, a través de otro fichero o por `import type`), ni el propio paquete, ni módulos de Node. Tampoco usa `fetch`, `process` ni `Date`, ni por `globalThis`, y se comprueba también con un `tsc` aislado.
- **El código de producción no alcanza `@pagaqr/check` ni `devDependencies`,** ni directa ni transitivamente, y no sale de `src/` por una ruta relativa.
- **`@pagaqr/checkout-react` solo importa tipos de `pagaqr`.** ESLint rechaza en todo el repositorio la forma `import { type X }`, que con `verbatimModuleSyntax` carga el módulo en ejecución.
- **Cada regla tiene un caso con mutante temporal en `tools/arch-mutants/`,** que se limpia siempre, y un contrapeso de árbol limpio.

#### Pruebas e integración continua

**Perfiles de ejecución y CI** ([test/](test/README.md), [.github/workflows/ci.yml](.github/workflows/ci.yml)):

- **Perfiles `ligero` (por defecto), `eficiente` y `rapido`,** con los workers de cada batería acotados a núcleos − 1. Un perfil inexacto falla, y `VITEST_MAX_WORKERS` gana y también se acota.
- **Cada proyecto de Vitest corre en su propio grupo,** para que la configuración sea válida con cualquier perfil y número de núcleos.
- **CI con los jobs `lint`, `typecheck`, `test` (perfil `eficiente`) y `arquitectura`,** en cada push y en cada pull request, con `--frozen-lockfile`.
- **Pruebas del repositorio:**
  - que nada versionado enlaza a la carpeta de trabajo privada ni usa sus identificadores;
  - que cada paquete, app y herramienta tiene su README;
  - que el CI corre lo que dice.

---

### 📚 Documentation

| Archivo | Cambios |
| --- | --- |
| `README.md`, `CLAUDE.md`, `AGENTS.md`, `SECURITY.md`, `CONTRIBUTING.md` | Presentación, guía para agentes, política de seguridad y contribución con DCO |
| `LICENSE`, `NOTICE` | Apache-2.0 (texto oficial) |
| `docs/` | El framework de documentación completo; índice del proyecto, arquitectura y variables de entorno |
| `docs/decisions/0001` a `0003` | Hexagonal con núcleo funcional, empaquetado híbrido, fronteras con dependency-cruiser |
| `docs/development/carriles.md` | Propiedad de cada ruta entre los dos carriles de desarrollo y el contrato de exportación de `@pagaqr/check` |
| `docs/residuos-de-auditoria.md` | Lo que la auditoría de cierre registró sin bloquear, con responsable |
| `test/*.md` | Pautas, herramientas, perfiles de ejecución y aislamiento de bases de datos |

---

### 🧪 Testing

**Verificación**:

- `pnpm verify`: lint, tipos, fronteras, catálogo y pruebas. 14 archivos y 86 pruebas en verde ✅
- Auditoría de cierre: 9 bloqueantes corregidos, cada uno con la mutación de su contrato. 40 mutaciones en total, todas en rojo por la prueba que las vigila ✅
- `pnpm install --frozen-lockfile` en una copia limpia ✅, y falla con un lockfile desfasado ✅

<!-- ============================================================ -->
<!-- PLANTILLA PARA NUEVAS VERSIONES                               -->
<!-- Copia este bloque al crear un nuevo release                   -->
<!-- ============================================================ -->

<!--
## [X.Y.Z] - YYYY-MM-DD - 📌 TÍTULO DESCRIPTIVO DEL RELEASE

### 🎯 Resumen

**Tipo de release**: (Feature / Corrección / Mejora / etc.)

Descripción breve del release y su propósito.

---

### ✨ Added

#### Nombre de la Feature

**Descripción** ([archivo-relevante.ext](ruta/al/archivo.ext)):

- Detalle 1
- Detalle 2

---

### 🐛 Fixed

#### Nombre del Bug Corregido

**Problema** ([archivo-relevante.ext](ruta/al/archivo.ext)):

- **Error reportado**: Descripción del síntoma
- **Causa raíz**: Explicación técnica
- **Impacto**: Efecto en usuarios/sistema

**Solución implementada**:

- Descripción de la corrección aplicada

---

### 🔄 Changed

- Descripción del cambio realizado

---

### 📚 Documentation

| Archivo | Cambios |
|---------|---------|
| `docs/archivo.md` | Descripción del cambio |

---

### 🧪 Testing

**Verificación**:

- Caso de prueba 1 ✅
- Caso de prueba 2 ✅

---

**Archivos modificados**:

| Archivo | Líneas | Descripción |
|---------|--------|-------------|
| `ruta/archivo.ext` | +X/-Y | Descripción del cambio |

-->
