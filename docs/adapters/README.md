# Adaptadores

> Estado de cada adaptador de persistencia, de transporte HTTP y de destino de
> despliegue: qué está comprobado, con qué evidencia y qué sigue pendiente.
>
> **Última actualización:** 2026-12-04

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

| Adaptador | Tipo | Estado | Ficha |
| --- | --- | --- | --- |
| `@pagaqr/mysql` | Persistencia (MySQL con InnoDB) | Local en Node 26; Node 24 y Linux pendientes del CI del PR | [mysql.md](mysql.md) |
| `@pagaqr/mongodb` | Persistencia (MongoDB con *replica set*) | Local en Node 26; Node 24 y Linux pendientes del CI del PR | [mongodb.md](mongodb.md) |
| `@pagaqr/dynamodb` | Persistencia (DynamoDB, probado contra DynamoDB Local) | Local en Node 26; Node 24 y Linux pendientes del CI del PR | [dynamodb.md](dynamodb.md) |
| `@pagaqr/express` | Transporte HTTP (Express) | Pendiente de registrar evidencia local y del CI del PR | [express.md](express.md) |
| Docker Compose | Destino de despliegue (contenedores) | Local en macOS arm64; CI en Linux pendiente del PR | [docker-compose.md](docker-compose.md) |

`@pagaqr/postgres` es la referencia de la suite y se documenta en su
[README](../../packages/postgres/README.md).

## Pendientes

| Adaptador | Tipo | Responsable | Condición de cierre |
| --- | --- | --- | --- |
| Netlify | Destino de despliegue | Erasmo | Despliegue alojado con su recorrido verificado. Sin acceso a la cuenta, la ficha declara solo lo verificado en local |
| Cloud Run | Destino de despliegue | Erasmo | Lo mismo que Netlify, sobre Cloud Run. Parte de la imagen `demo` y de su digest `linux/amd64` ([docker-compose.md](docker-compose.md#cloud-run)) |

Al acreditar un pendiente, su fila sale de esta tabla y gana una ficha con la
misma estructura que las de arriba.
