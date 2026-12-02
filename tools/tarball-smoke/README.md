# tarball-smoke

El smoke compila y empaqueta `pagaqr`, `@pagaqr/postgres` y `@pagaqr/check`. Instala los tarballs en dos tiendas temporales fuera del workspace y verifica su procedencia, integridad y licencias.

La tienda de desarrollo ejecuta el contrato público de persistencia con una base local nueva por caso. El contrato usa el adaptador instalado con el rol de aplicación. La orden del [workflow de ejemplo](fixtures/store/.github/workflows/pagaqr-check.yml) ejecuta el CLI instalado y comprueba que dos entregas del aviso dejan una sola confirmación. El workflow supone que la tienda tiene su propio lockfile, inventario y manifiesto de Check.

La tienda de producción instala el SDK, el adaptador y el driver de PostgreSQL. `npm audit signatures` verifica las dependencias de registro en ambas tiendas y el smoke compara su conteo con los paquetes de registro instalados. Durante esa orden, un `overrides` temporal apunta los peers locales a sus tarballs. El manifiesto se restaura por bytes. Para los tarballs locales, el smoke verifica SHA-256 y la integridad SHA-512 del lockfile de npm.

Para correr el smoke, levanta el [PostgreSQL de pruebas](../../test/compose.postgres.yaml), apunta `PAGAQR_TEST_DATABASE_URL` al puerto de tu carril y habilita acceso al registro de npm.

```sh
TEST_PROFILE=ligero pnpm exec vitest run --project repo-ci-tarball tools/tarball-smoke/test/integration/installed-shop.test.ts
```

La misma batería verifica las entradas de servidor y el arranque CommonJS del SDK instalado.

- **Responsable (ver `docs/development/carriles.md`):** carril B.
