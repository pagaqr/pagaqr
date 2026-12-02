# Residuos de auditoría

> Lo que una auditoría de cierre encontró y no impedía cerrar: cada residuo
> tiene un ID estable, un responsable y la condición que lo sostiene. Un
> residuo cuya condición deja de cumplirse se reclasifica con el mismo ID.
>
> **Última actualización:** 2026-12-02

---

## Abiertos

| ID | Qué | Responsable | Se sostiene mientras |
| --- | --- | --- | --- |
| R-01 | Las pruebas de fronteras comprueban que la regla salta, no su severidad: una regla rebajada a `warn` seguiría pasando, y `lint:arch` y `lint` saldrían con 0 | Carril A | Ninguna regla de `.dependency-cruiser.cjs` ni del bloque del núcleo de `eslint.config.ts` baja de `error` |
| R-02 | `test/repo/ci.test.ts` compara los nombres de los jobs, no las órdenes que corren; y `"pnpm lint"` casa como subcadena con `"pnpm lint:arch"` | Carril B | `ci.yml` y el script `verify` no cambian sin revisión de la coordinación |
| R-03 | La dirección catálogo → tabla de `tools/check-catalog.mjs` no tiene prueba propia | Carril B | `check-catalog.mjs` no cambia |
| R-04 | `test/repo/readmes.test.ts` enumera a mano las herramientas y carpetas que exigen README | Carril A | No se añade una herramienta sin `package.json` |
| R-05 | La prueba de la selección de Vitest vacía acepta cualquier fallo, no el de «no hay ficheros» | Carril A | — |
| R-06 | Prettier (`pnpm format`) y `pnpm lint:md` no forman parte de `verify` ni del CI | Carril B | Se corren en cada validación de cierre |
| R-07 | Los tarballs no llevan `LICENSE` ni `NOTICE` (Apache-2.0 §4.a pide entregar la licencia) | Carril B (`tools/tarball-smoke`) | No se publica ninguna versión real |
| R-08 | `docs/architecture.md` describe los *peers* de los drivers que los manifiestos aún no declaran | Carril de cada adaptador | Los adaptadores siguen siendo esqueletos |
| R-09 | `.github/CODEOWNERS` no cubre `package.json`, `test/repo/`, `tsconfig*.json` ni `pnpm-workspace.yaml` | Jorge (protección de rama) | `main` no tiene protección de rama |
| R-10 | Los jobs `typecheck` y `arquitectura` del CI corren sin `dist/` | Carril B | Ningún paquete importa a otro fuera de `import type` resuelto por nombre |
| R-11 | El build de `@pagaqr/check` genera la entrada raíz, `pey-mock` y `cli`. Falta materializar `contracts/persistence` cuando se integre la suite de A | Carril A (suite) y coordinación (integración) | **Resuelto (2026-12-02):** la suite existe y el build la materializa en `dist/contracts/persistence/`; Check se construye con `tsc -b` contra las declaraciones de `pagaqr` |
| R-12 | El typecheck de `pagaqr-tipos` podría ver un mutante transitorio de `arch-mutants` | Carril A | No aparece un rojo intermitente; cada proyecto corre en su propio grupo de Vitest |
| R-13 | `const g = globalThis; g.Date.now()` evade las reglas del núcleo en ESLint | Carril A | — |
| R-14 | Una subida de Dependabot cambia el catálogo sin `versiones.md`, y `check:catalog` la pone en rojo | Carril B | Por diseño: cada subida se registra en la tabla |
| R-15 | Sin `publishConfig.access`, `prepack` ni *provenance* en los paquetes | Carril B (publicación) | No se publica |
| R-16 | Rutas de máquina en `carriles.md`, `Template version` en `docs/README.md` y `minimumReleaseAge` implícito | Carril A | — |
| R-17 | La primera receta de rotura del criterio del núcleo («quitar `type-only` del alcance») no aplica: la regla no filtra por tipo de dependencia | — | La otra receta (`tsPreCompilationDeps: false`) sí aplica y se midió |
| R-18 | El puerto entrega `paidAt?: Date`, pero el núcleo exige `paidAtMs: number`. Un relleno `?? 0` en la orquestación reabriría el pago tardío; lo seguro es `paidAt?.getTime()`, porque el núcleo trata lo ausente como pendiente | Carril A (orquestación) | **Resuelto (2026-12-02):** `toEvidence` devuelve evidencia incompleta sin `chargeId` o sin `paidAt`, y la decisión queda pendiente; nunca rellena con `0` |
| R-19 | La cancelación del intento y la transacción que ya confirmó el pedido no tienen fuente en los puertos (`ChargeAttempt`, `OrderSnapshot` y `ConfirmResult`) | Carril A (persistencia y orquestación) | **Resuelto (2026-12-02):** `ChargeAttempt` y `OrderSnapshot` llevan `cancelled`, la máquina de estados tiene el intento cancelado y `confirmedTransactionId` da la transacción que ya confirmó el pedido |
| R-20 | `ConfigPort` y la configuración que valida el núcleo no coinciden. `peyApiKey` daría `unknown_key`, el identificador de la llave no tiene fuente y el puerto nombra al proveedor | Carril A | La configuración no se arma todavía desde un puerto |
| R-21 | `PaymentGatewayPort` no tiene la consulta por cuenta bancaria, y el núcleo no distingue de dónde viene el `bankAccountId` de la evidencia | Carril A (adaptador de pey y conciliador) | La pasarela ya tiene la consulta por cuenta bancaria, que llena el `bankAccountId` de cada transacción, y la consulta de la cuenta. La consulta por transacción no lo trae, y la evidencia lo deja ausente. Se sostiene mientras el conciliador no use la consulta por cuenta |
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
| R-44 | Un 2xx inesperado al crear un cobro se trata como rechazo cierto (`adapters/pey/index.ts`), aunque el puerto dice que solo un rechazo cierto prueba que no hay cobro | Coordinación (orquestación del SDK) | pey responde 201 al QR y 200 al push, como fija su OpenAPI |
| R-45 | En el ejemplo del OpenAPI, el `payableId` de un push difiere del `id` de su transacción, y el núcleo exige `payableId` igual al cobro del intento; el simulador supone que son iguales | Coordinación (orquestación del SDK) | Ningún push se confirma todavía; la captura real del aviso lo decide |
| R-46 | Un aviso de pago auténtico de un cobro que la tienda no conoce solo deja su id y un evento, con un logger todavía opcional | Coordinación (orquestación del SDK) | El logger es opcional hasta que exista su adaptador |
| R-47 | El adaptador de pey acepta un monto de 0, que pey interpreta como QR de monto abierto | Coordinación (orquestación del SDK) | La orquestación, que rechaza el total 0 antes de llamar, todavía no existe |
| R-48 | Un pago pendiente puede salir de la conciliación si un checkout nuevo vence su intento | Coordinación (conciliador) | El conciliador no existe |
| R-49 | La respuesta del manejador del aviso puede afirmar `confirm` cuando la base respondió `not_pending` | Coordinación (orquestación del SDK) | Nadie consume la decisión de la respuesta |
| R-50 | La tienda *fixture* no registra los cobros fallidos o inciertos, y calcula por separado el vencimiento del intento y el del cobro | Carril B | Es una *fixture* de pruebas, no la demo |
| R-51 | La caída por clave duplicada de la confirmación no se alcanza, y etiquetaría como pago tardío una transacción reutilizada entre pedidos | Coordinación | El núcleo ata cada transacción a su cobro |
| R-52 | En la suite de persistencia, el límite de push inválido se acepta con cualquier rechazo, y la entrega «a la vez» depende del tiempo | Coordinación | La base respalda el rechazo (`phone_key NOT NULL`), y `SKIP LOCKED` tiene su prueba de concurrencia |
| R-53 | «Sin CLABE ni celular» se comprueba por nombre de columna, y el HMAC de `phoneKey` lo calcula la orquestación | Coordinación (orquestación del SDK) | La persistencia nunca recibe el número |
| R-54 | Las *peers* declaradas con `catalog:` (`pg` en `@pagaqr/postgres`, `vitest` en Check) se publican como versiones exactas | Carril B (publicación) | Nada se publica todavía |
| R-55 | `lint:arch` puede no resolver los paquetes del workspace en el CI, que no construye `dist` | Coordinación | Las reglas del núcleo no dependen de esa resolución |
| R-56 | Las subrutas ponen la condición `browser` primero, y un runtime de borde que la declare recibiría el guardián | Coordinación | El SDK declara Node 24 o posterior |
| R-57 | Dos escenarios de la spec necesitan la composición del SDK, que aún no existe: el reinicio con un `createPagaqr` nuevo y el HMAC de `phoneKey` | Coordinación (orquestación del SDK) | `createPagaqr` no existe; el plan de la orquestación los cubre |
| R-58 | Dos árboles de trabajo con el mismo `PAGAQR_STACK_PROJECT` comparten contenedores y datos sin aviso, y la contraseña de la base de la pila tiene un valor por defecto compartido | Carril B | Cada árbol fija su propio proyecto; la *fixture* de pruebas usa nombres aleatorios |
| R-59 | La *fixture* de Compose baja la pila sin `--volumes`, y cada corrida de `repo-docker` deja volúmenes con nombre aleatorio | Carril B | Se limpian a mano; no comparten datos entre corridas |
| R-60 | Las sondas de salud de MySQL, MongoDB y DynamoDB del Compose no se ejecutan en ninguna parte | Carril B | La matriz de los cuatro motores no existe todavía |
| R-61 | Un import lateral del SDK en un bundle de cliente se detecta al ejecutar, no al construir | Carril B | Los imports con nombre sí fallan al construir |
| R-62 | El job que exige el CI usa acciones fijadas por etiqueta, no por SHA, y prepara pnpm sin usarlo | Carril B | Dependabot vigila las acciones; el escáner de secretos sí va por SHA |
| R-63 | El *gate* del CI exige al menos una prueba por batería, así que un `--shard` o un `--exclude` en la orden pasarían | Carril B | La orden de pruebas del CI la vigila `test/repo/ci.test.ts` |
| R-64 | Un paquete propio declarado con versión del registro falla al instalar, no por la aserción de la lista permitida | Carril B | La instalación con el lockfile congelado lo detiene |
| R-65 | El *gate* y la cuenta por batería solo corren en el CI, y los push validados en local van con `[skip ci]` | Coordinación | Cada push sigue a un `pnpm verify` local completo; una corrida remota real queda pendiente |
| R-66 | La batería `repo` necesita Docker y red para la sonda de gitleaks | Carril B | Falla con un mensaje claro, nunca se salta |
| R-67 | El *smoke* del *tarball* reconstruye `dist/` dentro del árbol compartido, y no afirma el resultado del mutante de Check | Carril B | Las baterías que construyen no se solapan |
| R-68 | Imágenes de Compose fijadas solo por etiqueta; la versión de pnpm duplicada en el `Dockerfile`; la red de laboratorio no es interna; el *smoke* no conserva su lockfile | Carril B | La imagen de producción sí va por *digest* |
| R-69 | `CODEOWNERS` no cubre la configuración del escáner, el hook, `pnpm-workspace.yaml` ni `SECURITY.md`, y el hook de pre-commit se activa a mano | Jorge (configuración del repositorio) | La protección de `main` aún no exige la revisión del dueño |
