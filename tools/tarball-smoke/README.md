# tarball-smoke

El smoke compila y empaqueta `pagaqr`, `@pagaqr/postgres` y `@pagaqr/check`. Instala los tarballs en dos tiendas temporales fuera del workspace y verifica su procedencia, integridad y licencias.

La tienda de desarrollo ejecuta el contrato público de persistencia con una base local nueva por caso. El contrato usa el adaptador instalado con el rol de aplicación. La orden del [workflow de ejemplo](fixtures/store/.github/workflows/pagaqr-check.yml) ejecuta el CLI instalado y comprueba que dos entregas del aviso dejan una sola confirmación.

La tienda de ejemplo inicia con `await createPagaqr(deps)` con el mismo `bankAccountId`
en la configuración, la pasarela y la tienda. El arranque coteja los tres
identificadores y revisa el estado y la CLABE antes de habilitar el cobro. `createFetchRoutes` recibe el checkout
con el origen de la tienda y toma el monto del pedido. `startCharge` envía a pey
la referencia del intento. `createNoticeRoute` recibe los avisos con el cuerpo
original y las cabeceras de firma. [Montaje de la tienda instalada](fixtures/store/tests/shop.mjs).

Para usar la plantilla, copia el contenido de [la tienda de ejemplo](fixtures/store) a la raíz del proyecto consumidor, incluidos los archivos ocultos. La plantilla incluye el manifiesto, el inventario y el mutante que usa Check. El workflow ejecuta `npm ci` con el lockfile del proyecto consumidor. Si modificas un artefacto declarado, actualiza su SHA-256 en el manifiesto.

La tienda de producción instala el SDK, el adaptador y el driver de PostgreSQL. `npm audit signatures` verifica las dependencias de registro en ambas tiendas y el smoke compara su conteo con los paquetes de registro instalados. Durante esa orden, un `overrides` temporal apunta los peers locales a sus tarballs. El manifiesto se restaura por bytes. Para los tarballs locales, el smoke verifica SHA-256 y la integridad SHA-512 del lockfile de npm.

Para correr el smoke, levanta el [PostgreSQL de pruebas](../../test/compose.postgres.yaml), apunta `PAGAQR_TEST_DATABASE_URL` al puerto de tu carril y habilita acceso al registro de npm.

```sh
TEST_PROFILE=ligero pnpm exec vitest run --project repo-ci-tarball tools/tarball-smoke/test/integration/installed-shop.test.ts
```

La misma batería verifica las entradas de servidor y el arranque CommonJS del SDK instalado, el puente `@pagaqr/express` instalado desde CommonJS y los tarballs de `@pagaqr/mysql`, `@pagaqr/mongodb` y `@pagaqr/dynamodb` en consumidores limpios ([prueba de `@pagaqr/mysql`](test/integration/mysql-package.test.ts), [prueba de `@pagaqr/mongodb`](test/integration/mongodb-package.test.ts), [prueba de `@pagaqr/dynamodb`](test/integration/dynamodb-package.test.ts)).

- **Responsable (ver `docs/development/carriles.md`):** carril B.
