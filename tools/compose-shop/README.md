# Tienda fixture de Compose

Esta herramienta privada reproduce un cobro QR sintético con el SDK, el
adaptador PostgreSQL y el simulador de pey. El perfil `postgres` crea una red y
un volumen propios del proyecto. El servidor de la fixture solo admite su
destino de Compose y devuelve estado sintético por puertos de loopback.

## Construir con presupuesto limitado

Desde la raíz, crea el builder una vez para el worktree. Su configuración
limita a una operación de BuildKit a la vez. Las dos órdenes de build se
ejecutan en secuencia. [Configuración de BuildKit](https://docs.docker.com/build/buildkit/configure/#max-parallelism).

```powershell
docker buildx create --name pagaqr-carril-b-shop-builder --driver docker-container --driver-opt memory=3g,cpu-period=100000,cpu-quota=200000 --buildkitd-config test/setup/docker-buildkit.toml
docker buildx build --builder pagaqr-carril-b-shop-builder --load --target production --tag pagaqr-compose-shop:local .
docker buildx build --builder pagaqr-carril-b-shop-builder --load --target mock --tag pagaqr-compose-pey:local .
```

El Dockerfile fija Node 26.14.0 y la versión de pnpm del workspace. La etapa
final recibe la salida de `pnpm deploy --prod`, con el SDK, el adaptador y su
driver. La etapa `mock` conserva por separado los archivos de desarrollo.
El contexto se limita a manifiestos y fuentes de build.

## Levantar la pila

Usa un nombre y una contraseña sintética de base exclusivos del proyecto.
Los puertos disponibles se asignan en loopback. Para elegir uno concreto,
configura `PAGAQR_STACK_PG_PORT`, `PAGAQR_STACK_SHOP_PORT` o
`PAGAQR_STACK_CONTROL_PORT` según el servicio.

```powershell
$env:PAGAQR_STACK_PROJECT = 'pagaqr-carril-b-shop'
$env:PAGAQR_STACK_DB_PASSWORD = 'pagaqr-shop-synthetic'
docker compose --parallel 1 --profile postgres up -d --no-build --wait
docker compose port shop 3000
docker compose port pey 3002
docker compose logs --tail 20 shop
docker compose --profile postgres down
```

El servidor espera `createPagaqr` con la cuenta del simulador en la
configuración, la pasarela y la tienda. Luego monta las rutas de cobro y aviso
de Fetch. Envía al checkout el origen sintético y un
pedido de la fixture. La respuesta del SDK contiene el estado y la expiración.

```powershell
$shop = (docker compose port shop 3000).Trim()
Invoke-RestMethod -Method Post -Uri "http://$shop/checkout" `
  -Headers @{ Origin = 'http://shop:3000' } -ContentType 'application/json' `
  -Body '{"orderId":"ord_compose_fixture_0000000000","channel":"qr"}'
docker compose exec -T postgres psql -U pagaqr -d pagaqr_test -Atqc 'SELECT charge_id FROM pagaqr_attempts'
```

El control local de pey recibe `POST /pay/<id>` con el token sintético
`PAGAQR_STACK_CONTROL_TOKEN`. Entrega dos veces el aviso firmado a la tienda.
`GET /order` devuelve el conteo de confirmaciones.

Selecciona un motor por corrida.

| Perfil | Alcance |
| --- | --- |
| `postgres` | Postgres, tienda y doble. El Postgres extiende la configuración de pruebas del repositorio |
| `mysql` | MySQL LTS con un `SELECT 1` autenticado |
| `mongodb` | MongoDB con un primario escribible de `rs0`. El cliente del host agrega `directConnection=true` |
| `dynamodb` | DynamoDB Local en memoria y un sondeo firmado de `ListTables` |

La batería `repo-docker` mide el recorrido completo y compara dos proyectos
PostgreSQL. Los otros perfiles se verifican por configuración antes de
levantar las baterías de sus motores.
