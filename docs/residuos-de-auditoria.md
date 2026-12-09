# Residuos de auditoría

> Lo que una auditoría de cierre encontró y no impedía cerrar: cada residuo
> tiene un ID estable, un responsable y la condición que lo sostiene. Un
> residuo cuya condición deja de cumplirse se reclasifica con el mismo ID.
>
> **Última actualización:** 2026-12-08

---

## Contenido

- [Registro de cierre](#abiertos)
- [Dependencias de terceros](#dependencias-de-terceros)
- [Evidencia externa pendiente](#evidencia-externa-pendiente)
- [Decisiones de descarte](#decisiones-de-descarte)
- [Defectos del aparato de pruebas](#defectos-del-aparato-de-pruebas)
- [Línea base dinámica](#línea-base-dinámica)

La revisión usa la [escala de impacto y probabilidad](security/gestion-de-riesgos.md#evaluación-y-aceptación)
del modelo de amenazas. Evalúa en conjunto continuidad, autenticidad,
integridad y acceso. Las dependencias externas se revisan si cambia el
mecanismo del proveedor o se recibe evidencia nueva.

## Abiertos

| ID | Qué | Responsable | Se sostiene mientras |
| --- | --- | --- | --- |
| R-01 | Las pruebas de fronteras comprueban que la regla salta, no su severidad: una regla rebajada a `warn` seguiría pasando, y `lint:arch` y `lint` saldrían con 0 | Carril A | Ninguna regla de `.dependency-cruiser.cjs` ni del bloque del núcleo de `eslint.config.ts` baja de `error` |
| R-02 | `test/repo/ci.test.ts` compara los nombres de los jobs, no las órdenes que corren; y `"pnpm lint"` casa como subcadena con `"pnpm lint:arch"` | Carril B | `ci.yml` y el script `verify` no cambian sin revisión de la coordinación |
| R-03 | La dirección catálogo → tabla de `tools/check-catalog.mjs` no tiene prueba propia | Carril B | `check-catalog.mjs` no cambia |
| R-04 | `test/repo/readmes.test.ts` enumera a mano las herramientas y carpetas que exigen README | Carril A | No se añade una herramienta sin `package.json` |
| R-05 | La prueba de la selección de Vitest vacía acepta cualquier fallo, no el de «no hay ficheros» | Carril A | — |
| R-06 | Prettier (`pnpm format`) y `pnpm lint:md` no forman parte de `verify` ni del CI | Carril B | **Resuelto (2026-12-03).** `pnpm lint:md` corre en `verify` (`package.json:19`) y en CI (`.github/workflows/ci.yml:41`) |
| R-07 | Los tarballs no llevan `LICENSE` ni `NOTICE` (Apache-2.0 §4.a pide entregar la licencia) | Carril B (`tools/tarball-smoke`) | **Resuelto en el flujo de empaquetado (2026-12-03).** `tools/public-pack.ts:93` exige ambos archivos. Se conserva la verificación del artefacto publicado por versión |
| R-08 | `docs/architecture.md` describe los *peers* de los drivers que los manifiestos aún no declaran | Carril de cada adaptador | Los adaptadores siguen siendo esqueletos |
| R-09 | `.github/CODEOWNERS` no cubre `package.json`, `test/repo/`, `tsconfig*.json` ni `pnpm-workspace.yaml` | Jorge (protección de rama) | **Resuelto (2026-12-02).** `CODEOWNERS` cubre todo el repositorio con los dos dueños (`*`). Lo exige la protección de `main` (SG-03) |
| R-10 | Los jobs `typecheck` y `arquitectura` del CI corren sin `dist/` | Carril B | Ningún paquete importa a otro fuera de `import type` resuelto por nombre |
| R-11 | El build de `@pagaqr/check` genera la entrada raíz, `pey-mock` y `cli`. Falta materializar `contracts/persistence` cuando se integre la suite de A | Carril A (suite) y coordinación (integración) | **Resuelto (2026-12-02):** la suite existe y el build la materializa en `dist/contracts/persistence/`; Check se construye con `tsc -b` contra las declaraciones de `pagaqr` |
| R-12 | El typecheck de `pagaqr-tipos` podría ver un mutante transitorio de `arch-mutants` | Carril A | No aparece un rojo intermitente; cada proyecto corre en su propio grupo de Vitest |
| R-13 | `const g = globalThis; g.Date.now()` evade las reglas del núcleo en ESLint | Carril A | — |
| R-14 | Una subida de Dependabot cambia el catálogo sin `versiones.md`, y `check:catalog` la pone en rojo | Carril B | Por diseño: cada subida se registra en la tabla |
| R-15 | Sin `publishConfig.access`, `prepack` ni *provenance* en los paquetes | Carril B (publicación) | **Resuelto en el flujo de publicación (2026-12-03).** `packages/pagaqr/package.json:57` y `packages/pagaqr/package.json:73` declaran `prepack` y acceso. `.github/workflows/release.yml:100` genera procedencia al preparar el stage |
| R-16 | Rutas de máquina en `carriles.md`, `Template version` en `docs/README.md` y `minimumReleaseAge` implícito | Carril A | — |
| R-17 | La primera receta de rotura del criterio del núcleo («quitar `type-only` del alcance») no aplica: la regla no filtra por tipo de dependencia | — | La otra receta (`tsPreCompilationDeps: false`) sí aplica y se midió |
| R-18 | El puerto entrega `paidAt?: Date`, pero el núcleo exige `paidAtMs: number`. Un relleno `?? 0` en la orquestación reabriría el pago tardío; lo seguro es `paidAt?.getTime()`, porque el núcleo trata lo ausente como pendiente | Carril A (orquestación) | **Resuelto (2026-12-02):** `toEvidence` devuelve evidencia incompleta sin `chargeId` o sin `paidAt`, y la decisión queda pendiente; nunca rellena con `0` |
| R-19 | La cancelación del intento y la transacción que ya confirmó el pedido no tienen fuente en los puertos (`ChargeAttempt`, `OrderSnapshot` y `ConfirmResult`) | Carril A (persistencia y orquestación) | **Resuelto (2026-12-02):** `ChargeAttempt` y `OrderSnapshot` llevan `cancelled`, la máquina de estados tiene el intento cancelado y `confirmedTransactionId` da la transacción que ya confirmó el pedido |
| R-20 | `ConfigPort` y la configuración que valida el núcleo no coinciden. `peyApiKey` daría `unknown_key`, el identificador de la llave no tiene fuente y el puerto nombra al proveedor | Carril A | La configuración no se arma todavía desde un puerto |
| R-21 | Faltaba una consulta por cuenta que aportara evidencia de la cuenta bancaria | Carril A (adaptador de pey y conciliador) | **Resuelto (2026-12-02).** El conciliador consulta las transacciones de la cuenta y usa su `bankAccountId` como evidencia de la cuenta. `walks every page and stops at a cursor that does not advance` comprueba la consulta por cuenta y `the account and the key come from the signed notice, or from the query by account` comprueba el origen de la evidencia |
| R-21b | `@fast-check/vitest` no lo importa nadie, y su versión está exenta de la antigüedad mínima de pnpm | Carril A | Se retira o se usa en el siguiente trabajo del núcleo |
| R-22 | La sección de la decisión de `docs/architecture.md` no sitúa el pendiente «sin aviso ni cuenta en la consulta», que se evalúa tras la correspondencia | Carril A | — |
| R-23 | Faltan casos propios para un vencimiento o una hora de pago `Infinity` o `-Infinity`, y para los literales `base` y `tip` inexactos. El código actual los trata bien | Carril A | El guardia sigue siendo `Number.isFinite` y la lista de literales no cambia |
| R-24 | Faltan casos para un base64 con basura al final, una CLABE de 19 dígitos y una cuenta de solo espacios, y para la `key` de cada violación. El código actual los trata bien | Carril A | La expresión regular y los guardias no cambian |
| R-25 | Tipar el total del pedido como `number` compilaría | Carril A | El total sigue siendo `Centavos` |
| R-26 | La prueba de la mantisa enorme medía tiempo (500 ms) sin una cota en el código | Carril A | **Resuelto (2026-12-02):** falló bajo la carga de dos corridas en la máquina, como preveía su condición, y se retiró la aserción de tiempo; el resultado y el timeout de la prueba siguen vigilando el comportamiento |
| R-27 | El nombre de la prueba del `confirmedTransactionId` nulo dice «is not confirmed» y espera `confirm` (quiere decir que el pedido no cuenta como confirmado) | Carril A | — |
| R-28 | `configuredReceiver` es pública en `@pagaqr/check/pey-mock` sin criterio ni documentación | Carril B | Se decide al congelar la API del simulador |
| R-29 | Los schemas del OpenAPI de pey no traen `required` ni `additionalProperties`: Ajv acepta un `{}` como respuesta; algunas aserciones de tipo de `script` son siempre verdaderas | Carril B | La validación de transporte solo atrapa tipos erróneos; las reglas suplementarias cubren los campos esenciales |
| R-30 | La prueba de tipos del simulador compara `startPeyMock` con sus propios tipos y resuelve por `paths` a `src/`, no por `exports.types` | Carril B | La prueba del paquete instalado (fase 7 del carril B) cubre la entrada publicada |
| R-31 | Ninguna prueba del repo detecta que falte un proyecto `check-*` o que un `*.test.ts` nuevo quede sin batería | Coordinación | Las globs enumeran ficheros; un fichero nuevo se agrega a mano |
| R-32 | El detector de modificadores no ve `(test as any).skip`, `test!.skip`, `const { skip } = test` ni `global.it.skip` | Carril B | La spec pide alias y corchetes; el runner atrapa el salto si es el caso nombrado |
| R-33 | `.editorconfig` aplica `insert_final_newline` al OpenAPI fijado, que termina sin salto: guardarlo en un editor rompe su huella | Coordinación | `.gitattributes` con `eol=lf` protege el checkout; la huella fijada detecta cualquier cambio |
| R-34 | La regla `produccion-sin-check` no cubre `apps/` | Coordinación | La demo todavía no importa Check |
| R-35 | `docs/architecture.md`, `docs/development/carriles.md`, `test/README.md` y `CLAUDE.md` no describen del todo a Check (dependencias, entrada raíz, baterías `check-*`) | Coordinación | `docs/architecture.md` y el README de Check ya describen la suite de contrato; falta lo demás en la documentación del bloque del SDK |
| R-36 | Las copias de mutación y los reportes quedan en el directorio temporal; `child.kill()` no termina procesos nietos en Windows; la ruta de la copia no se canoniza | Carril B | En esta máquina no se reproduce un fallo; acumula ficheros temporales |
| R-37 | Con el reloj fijo, el orden de los listados del simulador desempata por inserción; un guion de falla no registra el monto literal en `requests()` | Carril B | Las pruebas no dependen de esos casos |
| R-38 | Ninguna frontera de arquitectura vigila `tools/pey-capture`: `lint:arch` solo cruza `packages/`, y su `tsconfig` mezcla `test/` con producción | Coordinación | La sonda no se publica y su aislamiento del *tarball* tiene prueba con mutación |
| R-39 | El paquete que Vercel despliega para la sonda no se verifica con `vercel build`, y no hay `.vercelignore` | Carril B | El despliegue es privado y temporal |
| R-40 | La purga de la sonda depende del cron de Vercel Pro y de `CAPTURE_PUBLIC_HOST`; el runbook debe decir que es el host al que llama el cron | Carril B | La purga tiene prueba; falta la instrucción operativa |
| R-41 | El retiro del receptor no ordena borrar los proyectos de Vercel y Neon; las tuplas muertas, el WAL y el PITR de Neon solo los neutraliza la destrucción de la llave | Carril B | Los sobres están cifrados por aviso; sin la llave privada no se leen |
| R-42 | Documentación de la sonda: índice de runbooks vacío, plantilla no seguida, aviso de privacidad mejor en `docs/compliance/`, `env-reference` sin sus variables | Carril B | Se completa en la documentación del bloque |
| R-43 | `.gitignore` no cubre los sobres exportados; la validación del hash OAEP y del módulo solo vive en `importCampaignPublicKey`; la firma vencida usa `Date.now()` en lugar del reloj inyectado | Carril B | Los sobres no se exportan dentro del repositorio |
| R-44 | Un `2xx` inesperado al crear un cobro se trataba como rechazo cierto | Coordinación (orquestación del SDK) | **Resuelto (2026-12-02).** El adaptador clasifica un `2xx` inesperado como cobro incierto. `treats an unexpected success status as uncertain` |
| R-45 | La confirmación de un push dependía de que dos identificadores de pey coincidieran | Coordinación (orquestación del SDK) | **Resuelto (2026-12-02).** El push pagado se confirma aunque el `payableId` difiera del `id` de la transacción. `confirms a paid push whatever its payable id` |
| R-46 | Un pago auténtico de un cobro desconocido quedaba sin incidencia y el logger era opcional | Coordinación (orquestación del SDK) | **Resuelto (2026-12-02).** El cobro desconocido queda registrado como incidencia y el manejador exige un logger validado. `records a payment for a charge this store does not know as an incident` y `keeps the validated logger when notice handler options change` |
| R-47 | El adaptador aceptaba cero centavos al crear un cobro | Coordinación (orquestación del SDK) | **Resuelto (2026-12-02).** La pasarela rechaza los montos menores a un centavo antes de llamar a pey. `refuses an amount below one cent without calling` |
| R-48 | Un checkout nuevo podía sacar un intento vencido de la conciliación | Coordinación (conciliador) | **Resuelto (2026-12-02).** El conciliador sigue revisando el intento vencido durante la ventana de gracia y puede registrar el pago como incidencia. `keeps a payment made in time after its attempt expired` |
| R-49 | El aviso podía informar una confirmación que la base no aplicó | Coordinación (orquestación del SDK) | **Resuelto (2026-12-02).** La respuesta refleja la decisión que la persistencia pudo aplicar. `answers with what the database decided, not with what it asked for` |
| R-50 | La tienda *fixture* no registra los cobros fallidos o inciertos, y calcula por separado el vencimiento del intento y el del cobro | Carril B | Es una *fixture* de pruebas, no la demo |
| R-51 | La caída por clave duplicada de la confirmación no se alcanza, y etiquetaría como pago tardío una transacción reutilizada entre pedidos | Coordinación | El núcleo ata cada transacción a su cobro |
| R-52 | En la suite de persistencia, el límite de push inválido se acepta con cualquier rechazo, y la entrega «a la vez» depende del tiempo | Coordinación | La ventana deslizante ya tiene pruebas de borde y concurrencia para push y tienda en la suite de contrato. El caso de límite inválido acepta cualquier rechazo. `SKIP LOCKED` conserva su prueba de concurrencia |
| R-53 | «Sin CLABE ni celular» se comprueba por nombre de columna, y el HMAC de `phoneKey` lo calcula la orquestación | Coordinación (orquestación del SDK) | La persistencia nunca recibe el número |
| R-54 | Las *peers* declaradas con `catalog:` (`pg` en `@pagaqr/postgres`, `vitest` en Check) se publican como versiones exactas | Carril B (publicación) | Nada se publica todavía |
| R-55 | `lint:arch` puede no resolver los paquetes del workspace en el CI, que no construye `dist` | Coordinación | Las reglas del núcleo no dependen de esa resolución |
| R-56 | Las subrutas ponen la condición `browser` primero, y un runtime de borde que la declare recibiría el guardián | Coordinación | El SDK declara Node 24 o posterior |
| R-57 | Faltaba comprobar la continuidad tras el reinicio y el almacenamiento de la clave del teléfono | Coordinación (orquestación del SDK) | **Resuelto (2026-12-02).** Una composición nueva conserva el intento incierto en la misma base y el teléfono se guarda como clave derivada por HMAC. `a new createPagaqr over the same database keeps an uncertain attempt blocking` y `never stores the phone, only its keyed hash` |
| R-58 | Dos árboles de trabajo con el mismo `PAGAQR_STACK_PROJECT` comparten contenedores y datos sin aviso, y la contraseña de la base de la pila tiene un valor por defecto compartido | Carril B | Cada árbol fija su propio proyecto; la *fixture* de pruebas usa nombres aleatorios |
| R-59 | La *fixture* de Compose baja la pila sin `--volumes`, y cada corrida de `repo-docker` deja volúmenes con nombre aleatorio | Carril B | Se limpian a mano; no comparten datos entre corridas |
| R-60 | Las sondas de salud de MySQL, MongoDB y DynamoDB del Compose no se ejecutan en ninguna parte | Carril B | La matriz de los cuatro motores no existe todavía |
| R-61 | Un import lateral del SDK en un bundle de cliente se detecta al ejecutar, no al construir | Carril B | Los imports con nombre sí fallan al construir |
| R-62 | El job que exige el CI usaba acciones fijadas por etiqueta y preparaba pnpm sin usarlo | Carril B | **Resuelto (2026-12-03).** Las acciones se fijan por commit y el gate solo prepara Node. Lo comprueban `pins every external action in the repository workflows` y la prueba de los jobs de CI |
| R-63 | El *gate* del CI exige al menos una prueba por batería, así que un `--shard` o un `--exclude` en la orden pasarían | Carril B | La orden de pruebas del CI la vigila `test/repo/ci.test.ts` |
| R-64 | Un paquete propio declarado con versión del registro falla al instalar, no por la aserción de la lista permitida | Carril B | La instalación con el lockfile congelado lo detiene |
| R-65 | El *gate* y la cuenta por batería solo corren en el CI, y los push validados en local van con `[skip ci]` | Coordinación | Cada push sigue a un `pnpm verify` local completo; una corrida remota real queda pendiente |
| R-66 | La batería `repo` necesita Docker y red para la sonda de gitleaks | Carril B | Falla con un mensaje claro, nunca se salta |
| R-67 | El *smoke* del *tarball* reconstruye `dist/` dentro del árbol compartido, y no afirma el resultado del mutante de Check | Carril B | Las baterías que construyen no se solapan |
| R-68 | Imágenes de Compose fijadas solo por etiqueta; la versión de pnpm duplicada en el `Dockerfile`; la red de laboratorio no es interna; el *smoke* no conserva su lockfile | Carril B | La imagen de producción sí va por *digest* |
| R-69 | `CODEOWNERS` no cubre la configuración del escáner, el hook, `pnpm-workspace.yaml` ni `SECURITY.md`, y el hook de pre-commit se activa a mano | Jorge (configuración del repositorio) | **Resuelto (2026-12-02).** `CODEOWNERS` cubre todo con los dos dueños, y `pnpm install` activa `.githooks` (`activates the repository hooks on install, and skips outside a checkout`). Que la revisión sea obligatoria depende de proteger `main` (SG-03) |
| R-70 | `reconcile` devuelve la decisión del núcleo, no la de la base | Coordinación | **Resuelto (2026-12-02).** `keeps a payment made in time after its attempt expired` y `reports a competing confirmation as a duplicate payment` comprueban la respuesta de la base |
| R-71 | El guardia «la orquestación no importa adaptadores» busca un literal | Carril B | **Resuelto (2026-12-02).** La regla del grafo rechaza el alcance por barril, imports dinámicos literales y tipos. ESLint impide destinos calculados. `rejects app reaching adapters through the package barrel` y `rejects app reaching composition through a dynamic import` |
| R-72 | `startup.apiKey` no se ata a la llave de la pasarela | Coordinación | **Resuelto (2026-12-02).** La pasarela coteja la llave sin exponer la suya (`isCredential`, en tiempo constante) y el arranque se niega con `gateway_credential_mismatch`: `refuses to start when the startup key is not the gateway credential` |
| R-73 | El acuse de la entrega usa `now()` de la base, no el reloj inyectado | Coordinación | **Resuelto (2026-12-02).** `lends an order to fulfil through the port until it is acknowledged` comprueba el instante del reloj y que el primer acuse se conserva |
| R-74 | Los intentos abandonados se listan en cada pasada del conciliador | Coordinación | **Resuelto (2026-12-02).** Un intento sin pago sale de la conciliación pasados su vencimiento y la gracia, cuando el listado cubre toda su vida (llegó al final o a un pago anterior a él): `retires an abandoned attempt once the whole listing shows it unpaid`, `retires an abandoned attempt when the listing reaches payments older than it`, `keeps an abandoned attempt while the listing does not cover its life` y `keeps reconciling an attempt within its grace` |
| R-75 | Las incidencias no se leen por el puerto ni se emiten por el logger | Coordinación | **Resuelto (2026-12-02).** la lista de pendientes `listIncidents({ limit })` y `resolveIncident` en los puertos de entrada y de persistencia, con la suite de contrato (`lists the incidents the store must resolve`, `hands out each pending incident until it is resolved`, `lists incidents recorded at the same moment`, `records one incident per transaction`); una incidencia por transacción (`records one incident for a transaction the reconciler and a late notice both see`); el evento `payment_incident` con su motivo desde el aviso y el conciliador (`announces every recorded incident through the store logger`, `announces an incident the reconciler records`). pey no tiene operación de devolución: el comercio devuelve desde su banco, y el README lo dice |
| R-76 | El tarball y la tienda Compose no ejercían `createPagaqr` ni `createNoticeRoute` | Carril B | **Resuelto (2026-12-02).** `verifies and detects every shipped control through installed Check` y `runs a synthetic checkout through the two container images and confirms exactly once` |
| R-77 | La imagen del QR y el contador de celulares viven en la memoria de cada instancia | Carril B | **Resuelto (2026-12-02).** `@pagaqr/postgres` ofrece `createPostgresQrStore` y `createPostgresPhoneCounter` (migración 006) para *serverless* y varias instancias: `serves a QR created by another routes instance`, `does not serve an expired QR from the shared store`, `detects the fourth phone of a session across instances once` y `stores only keyed hashes of sessions and phones` |
| R-78 | Defectos menores del aparato de pruebas (abajo) | Carril B | **Resuelto (2026-12-02).** El trap test recorre la lista blanca del logger leída del fuente; `emits route, notice and reconciliation diagnostics through the store logger` incluye `notice_too_large`; la prueba del destino asíncrono comprueba el efecto, no `.catch`; la barrera de la e2e se libera en `finally` (`releases the attempt barrier if the work fails`); la prueba de migraciones mira todo `.sql`; `documents exactly the configured Vitest projects` compara la lista con la configuración |
| R-79 | La pasarela relee `bankAccountId` de sus opciones en cada cobro, y `createPagaqr` no copia `store`: cambiarlos tras arrancar burla el cotejo de cuentas | Coordinación | **Resuelto (2026-12-02).** `uses the original gateway account after its options change` y `uses the original store account after its options change` comprueban los valores capturados |
| R-80 | El arranque no coteja la `baseUrl` de la pasarela con la validada | Coordinación | **Resuelto (2026-12-02).** `refuses a gateway URL different from the validated configuration` comprueba `gateway_url_mismatch` antes de consultar la cuenta |
| R-81 | La migración 005 retira tablas: una instancia vieja falla cerrada durante un despliegue escalonado, y el código no vuelve atrás tras ella | Coordinación | **Resuelto por diseño (2026-12-02).** Las migraciones solo van hacia adelante. El README de `@pagaqr/postgres` documenta la actualización: detener las instancias anteriores y aplicar las migraciones con el dueño antes de arrancar la versión nueva |
| R-87 | Dos despliegues del mismo SHA en el mismo proyecto y ambiente de Vercel comparten el estado `pagaqr-deploy-verify`. Hasta que la corrida del segundo publica su `pending`, Vercel puede ver el `success` del primero | Coordinación | Las Deployment Checks de Vercel exigen un nombre fijo por estado, así que no admiten uno por despliegue. Mismo SHA es mismo código; solo puede diferir la configuración, que se cambia por redespliegue y vuelve a verificarse |
| R-86 | Next 16 rechaza un ``TRACE`` con ``500`` y deja su traza en el log, antes de que la solicitud llegue al proxy o a la ruta. Los métodos que el App Router sí entrega responden ``405`` con ``Allow`` | Coordinación | La respuesta no expone datos y la ruta no se ejecuta |
| R-85 | El almacén de QR en memoria (``createInstanceQrStore``) no impide que la escritura tardía de un cobro reemplazado pise el material del vigente. El de Postgres sí lo impide | Coordinación | Solo se usa en una instancia y en desarrollo; los despliegues usan el de Postgres |
| R-84 | La versión de un pedido se guarda como `integer` de 32 bits (`pagaqr_attempts.order_version`). La ruta de cobro admite versiones hasta `Number.MAX_SAFE_INTEGER`, pero una foto con versión mayor a 2,147,483,647 falla en la persistencia y el cobro responde `503` | Coordinación | Un pedido que cambia una vez por segundo tardaría 68 años en llegar al límite |
| R-83 | Una base de la 0.3.0 que ya registró dos veces la misma transacción como incidencia impide crear el índice único de la migración 007 | Coordinación | No hay ninguna base en producción anterior a la 007 |
| R-158 | El rol de la aplicación conserva por omisión el permiso `TEMPORARY` de `PUBLIC`. Con SQL arbitrario puede crear en su conexión una tabla temporal con el nombre de una tabla del SDK, porque el SDK no califica el esquema | Operador de la base | Se requiere SQL arbitrario con la credencial de la aplicación, y con ese acceso ya se pueden insertar confirmaciones. Los triggers y funciones de la tienda califican sus tablas. El operador puede cerrarlo con `REVOKE TEMPORARY ON DATABASE <base> FROM PUBLIC` |
| R-159 | Las reglas de solo avance de la migración 011 (estado del intento, cancelación, `charge_id` y acuse de la entrega) solo existen en `@pagaqr/postgres`. Los adaptadores de MySQL, MongoDB y DynamoDB no las tienen | Coordinación | Sus permisos siguen protegiendo montos e historial; hacer retroceder un estado exige operaciones arbitrarias con la credencial de la aplicación |
| R-160 | En Compose y Cloud Run, el servidor Node de la demo recibe directo las conexiones. Un cliente que declara un cuerpo grande y lo envía muy lento mantiene abierta su conexión hasta el `requestTimeout` de Node (300 s), y el plazo propio del receptor de avisos no corre mientras tanto | Operador del despliegue | En Vercel la plataforma recibe la petición antes que la función. Durante la prueba, un aviso legítimo se confirmó igual. Donde la tienda sirva directo, se cierra con un proxy delante que limite el tiempo de recepción del cuerpo |
| R-161 | El conciliador revisa a lo más 50 páginas del listado de la cuenta (4000 pagos en pey). Un pago cuyo aviso se perdió y al que le siguen más pagos de esos antes de la siguiente corrida no se recupera: el intento queda emitido, sin incidente, y las corridas posteriores no lo alcanzan | Coordinación | El cron corre cada minuto, así que hacen falta más de 4000 pagos por minuto en la cuenta además de perder un aviso que pey reintenta. Mejora prevista: consultar por id de cobro los intentos que el listado no cubre |
| R-162 | El receptor de reportes CSP no limita su ritmo: en la prueba aceptó 500 reportes en 3 s, y cada uno con una directiva conocida escribe una línea de bitácora | Coordinación | **Resuelto (2026-12-09).** El receptor registra cada directiva conocida a lo más una vez por minuto: `logs each known directive at most once a minute, however many reports arrive`. El cuerpo, el tipo y el número de reportes por petición ya estaban acotados |
| R-163 | Las reclamaciones de consumo no tienen tope total por pedido. Dos operadores pueden abrir y aprobar varias del mismo pedido con evidencias distintas, cada una con su bonificación, y el reembolso ordinario corre aparte | Responsable de la operación de posventa | **Resuelto (2026-12-09).** Se eligió un tope de lo compensado. La base lo revisa al aprobar, con el pedido bloqueado: los reembolsos no pasan de lo cobrado, y con las bonificaciones no pasan del 120 %. Lo acreditan `caps refunds at the amount charged and all compensation at 120 percent of it per order` y `locks the order so two approvals at the same time cannot pass the cap together` |
| R-82 | Dos guardias de cierre de Codex no corrieron sobre el árbol commiteado (el import de `startup.test.ts` y el alias de `tsconfig`) | Carril B | **Resuelto (2026-12-02).** El cierre ejecuta `pnpm verify` sobre el índice congelado. `git write-tree` antes y después de las pruebas y `git rev-parse HEAD^{tree}` después del commit comprueban que se trata del mismo árbol |

## Dependencias de terceros

La [matriz](compliance/responsabilidad-compartida.md#codi-y-evidencia-de-terceros)
identifica el apoyo del SDK y el responsable de acreditar cada obligación.
Consulta las [versiones de los textos](compliance/responsabilidad-compartida.md#textos-de-referencia).

| ID | Qué | Responsable | Se sostiene mientras |
| --- | --- | --- | --- |
| R-88 | Circular 14/2017, regla 9.ª Bis, fr. IV, inc. c, num. 1. Importe del mensaje | pey y banco participante | Falta cotejar el importe incluido en el mensaje real. |
| R-89 | Circular 14/2017, regla 9.ª Bis, fr. IV, inc. c, num. 4. Vigencia | pey y banco participante | Falta evidencia de la vigencia efectiva en el mensaje real. |
| R-90 | Circular 14/2017, regla 9.ª Bis, fr. IV, inc. e. Vencimiento | Banco participante | Falta acreditar el estado del mensaje original al vencer. |
| R-91 | Circular 14/2017, regla 9.ª Bis, fr. V, inc. c, num. 4. Importe bancario | Banco u operador | Falta acreditar lo que presenta y envía la aplicación bancaria. |
| R-92 | Código de Comercio, art. 90, fr. I. Procedencia | pey | Falta evidencia del emisor para acreditar la procedencia en una disputa. |
| R-93 | Código de Comercio, art. 93, párr. 2. Atribución de firma | pey | El mecanismo de la integración usa un secreto compartido. La atribución cuando se exige firma requiere evidencia adicional del emisor. |
| R-94 | Código de Comercio, art. 97, fr. I. Exclusividad de datos de creación | pey | El secreto compartido impide acreditar datos de creación exclusivos con el mecanismo actual. |
| R-95 | Código de Comercio, art. 97, fr. II. Control exclusivo | pey | Emisor y receptor pueden calcular el HMAC. El control exclusivo exige evidencia de otro mecanismo. |
| R-96 | Código de Comercio, art. 90 Bis, párr. 3. Fiabilidad | pey | La presunción depende de la fiabilidad del método acreditada por el proveedor. |
| R-97 | CPF, art. 211 Bis 4, párr. 2. Consulta o copia no autorizada | Operador de la pasarela | Falta acreditar alcance de la credencial real y controles de consulta y copia. |
| R-98 | CPF, art. 211 Bis 5, párr. 1. Alteración o destrucción por usuario autorizado | Banco o entidad financiera aplicable | Falta evidencia de autorización, segregación y registro de modificaciones y destrucciones. Aplica según el alcance de la institución y del sistema. |
| R-99 | CPF, art. 211 Bis 5, párr. 2. Copia por usuario autorizado | Banco o entidad financiera aplicable | Falta evidencia de autorización, segregación y registro de copias. Aplica según el alcance de la institución y del sistema. |
| R-100 | LRITF, art. 56, párr. 1. Autenticación y canal contractual | ITF aplicable | Falta evidencia de la autenticación efectiva y del contrato de la API de la ITF que corresponda. |

## Decisiones de descarte

La coordinación registró valor bajo y esfuerzo alto para estas decisiones
con la capacidad y los servicios disponibles. Revisa la condición de cada
renglón con la escala de riesgo cuando cambie su premisa.

| ID | Qué | Responsable | Se sostiene mientras |
| --- | --- | --- | --- |
| R-101 | CIS Critical Security Controls · 18.1 | Coordinación | Descartado. Programa de pruebas de penetración periódicas: dos personas antes de la entrega; la prueba puntual queda en su propio tema. |
| R-102 | CIS Critical Security Controls · 18.2 | Coordinación | Descartado. Pruebas de penetración externas periódicas: requieren un tercero contratado y recurrencia. |
| R-103 | CIS Critical Security Controls · 18.3 | Coordinación | Descartado. Procedimiento de remediación de pentest: sin programa de pentest no hay hallazgos que remediar. |
| R-104 | CIS Critical Security Controls · 18.5 | Coordinación | Descartado. Pruebas de penetración internas periódicas: la capacidad del equipo no permite sostener la recurrencia antes de la entrega. |
| R-105 | OpenSSF Scorecard · Contributors | Coordinación | Descartado. Contributors de Scorecard: con dos personas solo sube sumando colaboradores de otras organizaciones. |
| R-106 | OpenSSF Scorecard · Maintained | Coordinación | Descartado. Maintained de Scorecard: el repo tiene menos de 90 días; además solo lo resuelve el tiempo. |
| R-107 | SLSA (Supply-chain Levels for Software Artifacts) · Build: Provenance is Unforgeable | Coordinación | Descartado. Procedencia infalsificable (SLSA L3): exige un constructor de confianza aislado fuera del job. |
| R-108 | SLSA (Supply-chain Levels for Software Artifacts) · Source: Source Verification Summary Attestations | Coordinación | Descartado. Atestación de verificación de fuente: GitHub no la emite y haría falta una herramienta propia. |
| R-109 | SLSA (Supply-chain Levels for Software Artifacts) · Source: Source Provenance | Coordinación | Descartado. Procedencia de fuente por revisión: GitHub no la emite y haría falta una herramienta propia. |

## Defectos del aparato de pruebas

R-78 reúne la enumeración manual de eventos, el aviso grande omitido, la
observación de `.catch`, la limpieza de las barreras y del servidor HTTP de
pruebas, la enumeración de migraciones y el índice incompleto de proyectos
de Vitest.

## Línea base dinámica

La línea base pasiva de la demo desechable revisó el documento principal y la respuesta del aviso sin firma. El documento respondió 200 y el aviso 401. ZAP 2.17.1 terminó el análisis de estas peticiones sin alertas. El alcance y el comando están en el [runbook de línea base](runbooks/linea-base-zap.md).

## Evidencia externa pendiente

El proyecto conserva la capacidad local y el procedimiento cuando los
tiene. El operador correspondiente acredita la ejecución o condición real
del entorno externo.

| ID | Qué | Responsable | Se sostiene mientras |
| --- | --- | --- | --- |
| R-110 | OpenSSF OSPS Baseline · OSPS-VM-06.02 | GitHub y coordinación | GitHub y los administradores deben acreditar que el análisis del SHA integrado bloquea cambios no conformes. |
| R-111 | CIS Critical Security Controls · 3.10 | Operadores de Neon, Vercel y pey | Operador de Neon y Vercel debe acreditar TLS verificable de los pools desplegados. |
| R-112 | NIST CSF · PR.DS-02 | Operadores de Neon, Vercel y pey | Operadores de los entornos y pey deben acreditar protección efectiva del tránsito, además de la guarda TLS del SDK. |
| R-113 | NIST CSF · PR.DS-01 | Operador de Neon | Neon y el operador deben acreditar cifrado, acceso y conservación de base y respaldos efectivos. |
| R-114 | NIST CSF · PR.DS-10 | Operadores de los servicios | Operadores de alojamiento y terceros deben acreditar manejo efectivo de memoria, trazas y respaldos. |
| R-115 | Ley Federal de Protección al Consumidor · LFPC:art.92.p.forma-de-pago | Banco participante y tienda | El banco debe acreditar la vía de reintegro CoDi y la tienda conserva aceptación de otra forma cuando corresponda. |
| R-116 | CIS Critical Security Controls · 6.5 | Operadores de los servicios | Administradores de Vercel, Neon y pey deben presentar evidencia efectiva de MFA o del mecanismo disponible. |
| R-117 | NIST CSF · PR.AA-03 | Operadores de los servicios | Operadores de GitHub, npm, Vercel, Neon y pey deben acreditar autenticación de sus identidades efectivas. |
| R-118 | NIST CSF · RC.CO-03 | Operador de la recuperación | El operador del servicio debe acreditar comunicaciones efectivas de progreso a interesados. |
| R-119 | NIST CSF · RC.CO-04 | Operador de la recuperación | El operador y el titular del servicio deben acreditar la actualización pública aprobada cuando aplique. |
| R-120 | CIS Critical Security Controls · 15.6 | Operadores y proveedores | pey y el operador deben acreditar ejecución recurrente del contrato y del monitor de producción. |
| R-121 | NIST CSF · GV.SC-07 | Operadores y proveedores | Operadores y proveedores deben aportar resultados de reevaluación recurrente de los servicios críticos. |
| R-122 | NIST CSF · DE.CM-06 | Operadores y proveedores | Operadores y proveedores deben acreditar que el monitor desplegado cubre los servicios pactados. |
| R-123 | NIST CSF · DE.CM-09 | Operadores y proveedores | Vercel, Neon y el operador deben acreditar observabilidad efectiva de producción, datos y dependencias. |
| R-124 | CIS Critical Security Controls · 16.7 | Erasmo y administradores de Neon y Vercel | Erasmo debe acreditar la aplicación de la plantilla de endurecimiento y el rol de runtime en Neon y Vercel. |
| R-125 | NIST CSF · PR.AA-05 | Erasmo y administradores de Neon y Vercel | Erasmo y los administradores deben acreditar permisos efectivos de producción y su revisión. |
| R-126 | NIST CSF · GV.SC-08 | Operadores e interesados externos | pey, Vercel o la tienda deben acreditar participación y contactos en planificación, respuesta y recuperación. |
| R-127 | NIST CSF · RS.MA-01 | Operadores e interesados externos | La tienda y el proveedor deben acreditar activación y coordinación en un incidente o ejercicio conjunto. |
| R-128 | NIST CSF · RS.CO-02 | Operadores e interesados externos | La tienda, hosting y proveedor deben acreditar la recepción de notificaciones cuando corresponda. |
| R-129 | NIST CSF · RS.CO-03 | Operadores e interesados externos | Los interesados externos deben acreditar intercambio y custodia del canal acordado. |
| R-130 | Código de Comercio · CCOM:art.92.fr.I.inc.b | pey o el emisor del mensaje | El emisor, el participante o el operador debe acreditar la parte del aviso que ocurre fuera del SDK. |
| R-131 | Código de Comercio · CCOM:art.92.fr.III.inc.b | pey o el emisor del mensaje | El emisor, el participante o el operador debe acreditar la parte del aviso que ocurre fuera del SDK. |
| R-132 | Código de Comercio · CCOM:art.93-bis.fr.I | pey o el emisor del mensaje | El emisor, el participante o el operador debe acreditar la parte del aviso que ocurre fuera del SDK. |
| R-133 | Código de Comercio · CCOM:art.97.fr.III | pey o el emisor del mensaje | El emisor, el participante o el operador debe acreditar la parte del aviso que ocurre fuera del SDK. |
| R-134 | NIST CSF · GV.SC-02 | Tiendas y proveedores | Tiendas y proveedores deben confirmar y acreditar coordinación de responsabilidades externas. |
| R-135 | NOM-151-SCFI-2016 · NOM-151-SCFI-2016:num.6.3 | PSC y tienda | El PSC debe emitir una constancia vinculada al original bajo custodia de la tienda. |
| R-136 | NOM-151-SCFI-2016 · NOM-151-SCFI-2016:ap.A.5.1.inc.a | PSC y tienda | El PSC debe aportar el certificado oficial mediante un canal confiable. |
| R-137 | NIST CSF · PR.IR-04 | Operador del despliegue | Se requiere evidencia externa del proveedor, participante u operador del entorno. |
| R-138 | OpenSSF OSPS Baseline · OSPS-VM-05.03 | GitHub, Dependabot y Scorecard | GitHub debe acreditar que el control automático se aplica a los cambios en main y a su cobertura de dependencias. |
| R-139 | OpenSSF Scorecard · Vulnerabilities | GitHub, Dependabot y Scorecard | Dependabot y Scorecard deben observar el corte publicado y que la alerta cerró. |
| R-140 | Standard Webhooks · Request timeouts | pey | pey debe confirmar el plazo contractual de webhook y el resultado con su emisor efectivo. |
| R-141 | OWASP Application Security Verification Standard · 4.1.2 | Vercel, operador y pey | Vercel y el operador deben acreditar que el borde rechaza HTTP de API sin redirigirlo. |
| R-142 | OWASP Cheat Sheet Series: Third Party Payment Gateway Integration y Webhook Security · WH-01 | Vercel, operador y pey | Vercel y el operador deben acreditar TLS mínimo y cadena confiable en el endpoint público. |
| R-143 | Standard Webhooks · Delivery success and failure | Vercel, operador y pey | pey y el operador deben acreditar aceptación de 2xx y tratamiento efectivo de fallos y redirecciones. |
| R-144 | Standard Webhooks · Enforcing HTTPS | Vercel, operador y pey | El alojamiento debe acreditar que el webhook público se sirve solo por HTTPS. |
| R-145 | Circular 14/2017 de Banxico, Reglas del SPEI · BANXICO-14-2017:regla.2a.fr.IX | pey, banco o participante | El participante o pey deben aportar la clave de rastreo que pueda cotejarse con el intento. |
| R-146 | Circular 14/2017 de Banxico, Reglas del SPEI · BANXICO-14-2017:regla.9a-bis.fr.III.inc.d | pey, banco o participante | pey y el participante deben acreditar la certificación o registro efectivo del generador. |
| R-147 | Circular 14/2017 de Banxico, Reglas del SPEI · BANXICO-14-2017:regla.9a-bis.fr.IV.inc.c.num.3 | pey, banco o participante | El participante aporta la referencia numérica real y pey define si la devuelve a la tienda. |
| R-148 | Circular 14/2017 de Banxico, Reglas del SPEI · BANXICO-14-2017:regla.9a-bis.fr.V.inc.h | pey, banco o participante | El banco y operador deben acreditar recepción del reporte y la notificación aplicable. |
| R-149 | Circular 14/2017 de Banxico, Reglas del SPEI · BANXICO-14-2017:regla.9a-bis.fr.V.inc.i | pey, banco o participante | El banco y operador deben acreditar reporte por importe incorrecto y su notificación al Administrador. |
| R-150 | Circular 14/2017 de Banxico, Reglas del SPEI · BANXICO-14-2017:regla.85a.p.3.fr.II | pey, banco o participante | El participante o Banco de México debe entregar el vínculo con la referencia efectiva. |
| R-151 | Circular 14/2017 de Banxico, Reglas del SPEI · BANXICO-14-2017:regla.85a.p.3.fr.V | pey, banco o participante | El participante o Banco de México debe acreditar el monto liquidado en el vínculo real. |
| R-152 | Ley para Regular las Instituciones de Tecnología Financiera · LRITF:art.73.p.1 | pey, banco o participante | La ITF aplicable debe acreditar sus controles sobre comunicaciones de información financiera. |
| R-153 | Ley de Instituciones de Crédito · LIC:art.142.p.1 | pey, banco o participante | La institución bancaria debe acreditar autorización y alcance de la comunicación de datos. |
| R-154 | OWASP Application Security Verification Standard · 13.3.4 | Operadores de las credenciales | pey, GitHub, npm y los operadores deben acreditar caducidad y rotación efectivas bajo sus mecanismos. |
| R-155 | CIS Critical Security Controls · 16.13 | Evaluador autorizado | Corresponde a un evaluador autorizado aportar evidencia de una evaluación de penetración independiente; la línea base pasiva tiene alcance acotado. |
| R-156 | NIST CSF · DE.CM-03. Actividad administrativa del personal en las plataformas | Administradores de GitHub, Vercel y Neon, y operador de pey | El cron y la bitácora local aportan señales del producto. Falta acceso autorizado a registros administrativos de las plataformas y evidencia de su revisión. |
| R-157 | OWASP ASVS · 11.2.2. Cambio de algoritmo de firma del aviso | pey y responsables del protocolo de avisos | El receptor acredita rotación de secretos con el algoritmo vigente. La transición a otro algoritmo depende de que pey y el protocolo lo publiquen y lo admitan. |
