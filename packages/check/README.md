# @pagaqr/check

Verifica una integración PagaQR durante el desarrollo. Incluye un simulador de
pey, un manifiesto de controles y un corredor de mutaciones para pruebas.

## Ejecutar Check

Usa Node 24 o posterior y ejecuta Check desde el proyecto de la tienda. Instala
una versión de Vitest compatible con la dependencia par de Check. Así, la
verificación usa el mismo runner que la tienda. En este corte, construye
Check desde el clon con `pnpm --filter @pagaqr/check build`. El ejecutable
queda en `packages/check/dist/cli/bin.js` y se puede lanzar con `node`.
[Instalación desde el repositorio](../../README.md#instalación).

- `pagaqr-check verify --root RUTA` comprueba el manifiesto y ejecuta los casos declarados.
- `pagaqr-check mutate --root RUTA --json` ejecuta contrapeso y mutación por control, en secuencia.
- `pagaqr-check pey-mock --port 0` arranca el simulador en loopback y muestra su URL.
- `pagaqr-check env [--json]` falla si el CI (`CI` verdadero) o un preview o despliegue de desarrollo de Vercel (`VERCEL_ENV`) tienen `PEY_API_KEY` sin un `PEY_BASE_URL` de loopback: fuera de producción solo se usa el simulador. Nombra las variables, nunca sus valores. En una máquina local o en `VERCEL_ENV=production` no aplica.

Consulta [Cómo auditar PagaQR](../../docs/compliance/como-auditar.md) para
descargar el reporte de riesgos del repositorio por SHA.

## Manifiesto de verificación

En la raíz de la tienda, `pagaqr.inventory.json` declara `requiredControls` y
`artifacts`. Mantén la lista de controles esperados bajo revisión. En
`pagaqr.check.json`, `version` vale `1` y `controls` es la lista de controles.
Cada control incluye los siguientes campos.

| Campo | Contenido |
| --- | --- |
| `id` | Identificador semántico estable en kebab-case |
| `references` | Una o más referencias, como `CWE-20`, `ASVS:v5.0.0-2.2.1`, `API10:2023`, `SSDF PW.8.2`, `LLM01:2025`, `ASI04` o `MCP01:2025` |
| `test` | `path`, `sha256`, `name` y, si hay varias baterías, `project`. Usa `suite > caso` para un caso dentro de una suite. |
| `mutant` | `path` y `sha256` de la definición JSON de la mutación |

El inventario también admite `pendingControls`. Cada registro tiene un `id`
único, un `owner` y una `phase` entera positiva. Check informa estos controles
como pendientes y los excluye del total de controles verificados.
El manifiesto admite `notCovered` para riesgos que quedan bajo otra
responsabilidad. Cada registro lleva un `id` sin repetir y un `reason`.
Un control que acredita una parte del riesgo puede llevar `externalReason`
para identificar la parte que requiere operación externa. El reporte lo
cuenta entre los controles ejecutados e indica su alcance parcial.

Los paths son relativos a la raíz y usan `/`. Cada definición de mutación
declara los `files` que necesita la copia y los `edits` que van a cambiar. Cada
edición nombra el `path`, un fragmento `before` que debe aparecer exactamente
una vez y un `after` distinto. La copia incluye la prueba declarada y el código
que ésta ejecuta. Usa imports relativos para el código local que se muta. Las
dependencias instaladas se reutilizan por enlace y se tratan como solo lectura.
Una receta de monorepo puede declarar `workspace: true`. Check prepara una
copia independiente con archivos que Git incluye, un Git local y los enlaces
de dependencias de cada paquete.

El contrapeso ejecuta el caso esperado antes de mutar. Un fallo ajeno, un
timeout, una prueba no recogida o un error del runner se informa por separado.
El reporte nombra el archivo y el caso de prueba. En texto identifica la
referencia normativa con «mapeado a». En JSON, `executedTests` dice cuántos
casos corrieron, y el campo `error` identifica los diagnósticos de Check sin
exponer mensajes de errores inesperados. La evidencia detallada queda en la
copia de la corrida después de comprobar las huellas y el inventario de rutas.
Usa fixtures sintéticas y conserva ese informe en un lugar privado.

## Simulador de pey

`@pagaqr/check/pey-mock` exporta `startPeyMock`, la interfaz de control y
`PEY_MOCK_CONTRACT_VERSION`. El simulador permite crear cargos, avanzar su
estado con `pay`, observar solicitudes y retener la respuesta de una creación
ya registrada. El envío de webhooks requiere un receptor explícito y se puede
repetir para comprobar reentregas. `close` libera el puerto y los observadores.

El contrato HTTP se coteja localmente contra el OpenAPI de pey 3.1.1, revisión
`2026-10-20`. El paquete conserva los bytes y su SHA-256. Los avisos se generan
con datos sintéticos y su firma se comprueba con un vector independiente.

## Suite de contrato de persistencia

`@pagaqr/check/contracts/persistence` exporta `describePersistenceContract`.
Un adaptador de persistencia, propio o de terceros, la llama desde su batería de
Vitest con un nombre y una fábrica, y hereda una prueba por garantía:

- un solo intento activo por pedido;
- el límite de push y los motivos de rechazo de la reserva;
- un aviso aplicado o registrado una sola vez;
- una confirmación por pedido, con su orden de entrega;
- la incidencia del pago duplicado;
- la orden de entrega tomada una sola vez.

La fábrica devuelve `{ persistence, dispose }` sobre una base real, migrada y
exclusiva de cada prueba: la suite usa identificadores fijos y supone que
ninguna prueba ve las filas de otra. La suite no depende de ningún driver;
`@pagaqr/postgres` la usa así en `test/integration/contract.test.ts`.

- **Responsable (ver `docs/development/carriles.md`):** carril B (salvo `src/contracts/persistence/`, del carril A).
