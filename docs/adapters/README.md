# Adaptadores

> Estado de cada adaptador de persistencia, de transporte HTTP y de destino de
> despliegue: qué está comprobado, con qué evidencia y qué sigue pendiente.
>
> **Última actualización:** 2026-12-05

---

## Cómo leer este índice

Un adaptador cuenta como **acreditado** cuando su batería corre contra el
motor o framework real y su celda de la matriz de CI ejecuta la suite común
completa. La celda falla si corre menos casos de los que registra la suite
(ver `expectedContractCases` en `tools/ci-required.ts`). Lo que solo se
comprobó en una Mac se declara **local**. Lo que espera al CI del PR se
declara **pendiente del CI del PR**.

La fuente de la matriz es `tools/ci-contract-inventory.json`. Un motor con
`contract: null` solo se sondea y no está acreditado.

## Adaptadores con ficha

Los adaptadores de MySQL, MongoDB, DynamoDB y Express todavía no están en npm.
Se instalan empacándolos desde el repositorio con `pnpm --filter <paquete> pack`.

| Adaptador | Tipo | Estado | Ficha |
| --- | --- | --- | --- |
| `@pagaqr/mysql` | Persistencia (MySQL con InnoDB) | Acreditado: 90 de 90 casos del contrato en Node 24 y 26 ([CI de `04aba65`](https://github.com/pagaqr/pagaqr/actions/runs/47550298723)) | [mysql.md](mysql.md) |
| `@pagaqr/mongodb` | Persistencia (MongoDB con *replica set*) | Acreditado: 90 de 90 casos del contrato en Node 24 y 26 ([CI de `04aba65`](https://github.com/pagaqr/pagaqr/actions/runs/47550298723)) | [mongodb.md](mongodb.md) |
| `@pagaqr/dynamodb` | Persistencia (DynamoDB, probado contra DynamoDB Local) | Acreditado: 90 de 90 casos del contrato en Node 24 y 26 ([CI de `04aba65`](https://github.com/pagaqr/pagaqr/actions/runs/47550298723)) | [dynamodb.md](dynamodb.md) |
| `@pagaqr/express` | Transporte HTTP (Express) | Acreditado: 13 de 13 casos de su batería en Linux ([CI de `04aba65`](https://github.com/pagaqr/pagaqr/actions/runs/47550298723)) | [express.md](express.md) |
| Docker Compose | Destino de despliegue (contenedores) | Acreditado: humo de salud y recorrido de navegador en Linux ([CI de `04aba65`](https://github.com/pagaqr/pagaqr/actions/runs/47550298723)) | [docker-compose.md](docker-compose.md) |
| Cloud Run | Destino de despliegue (imagen `demo`) | Alojado: `verificar-despliegue.mjs` 17 de 17, con compuerta antes del tráfico | [cloud-run.md](cloud-run.md) |
| Netlify | Destino de despliegue (Next.js Runtime) | Alojado: `verificar-despliegue.mjs` 15 de 17; las dos en rojo son la insignia de Netlify del plan gratuito, que la CSP bloquea | [netlify.md](netlify.md) |

`@pagaqr/postgres` es la referencia de la suite y se documenta en su
[README](../../packages/postgres/README.md).

## Pendientes

Ninguno.

Al acreditar un pendiente, su fila sale de esta tabla y gana una ficha con la
misma estructura que las de arriba.
