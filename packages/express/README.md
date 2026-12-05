# @pagaqr/express

Adaptador HTTP para Express: monta las rutas Fetch de `pagaqr` sobre una
aplicación Express sin reimplementarlas. El puente entrega al receptor los
bytes crudos que firmó pey y falla cerrado si un parser global ya consumió el
cuerpo.

- **Responsable (ver `docs/development/carriles.md`):** carril B.

## Qué hace el puente

`createExpressHandler(handler, options)` convierte la petición de Node en un
`Request` de Fetch, llama al manejador y escribe su `Response`:

- **Cuerpo crudo:** pasa los bytes tal como llegaron, sin leer ni volver a
  serializar el JSON, porque la firma cubre esos bytes.
- **Límite y plazo:** lee como máximo `maxBodyBytes` (65 536 por omisión, el
  mismo límite del verificador de avisos) más un byte. Si llega ese byte de
  más, el puente responde `413` con `no-store`, conteste lo que conteste la
  ruta: ninguna ruta trata un cuerpo cortado como si estuviera completo. El
  resto del cuerpo se descarta sin entregarse. Si el cuerpo no termina de llegar en
  `bodyTimeoutMs` (10 s por omisión), responde `408` con `no-store`.
- **Autoridad:** la URL que ve la ruta usa el `storeOrigin` configurado, con
  la ruta y la consulta de la petición. El encabezado `Host` no cambia la
  autoridad.
- **Respuesta:** conserva el estado, cada encabezado, incluidos varios
  `Set-Cookie`, y escribe el cuerpo en streaming como bytes. Un PNG llega
  íntegro.

El negocio lo deciden las rutas Fetch: `405` con `Allow`, el `404` opaco
para la sesión ajena y `Cache-Control: private, no-store` vienen de ellas.

El puente llama al manejador con dos argumentos: el `Request` y la petición de
Express. La ruta de avisos acepta un segundo argumento propio (el contexto con
la hora de llegada y la señal de plazo), así que se monta envuelta,
`(request) => notice(request)`. Montada directo, recibiría la petición de
Express en lugar de su contexto.

## Orden de middleware

Monta las rutas de `pagaqr` **antes** de `express.json()` y de cualquier otro
parser de cuerpo:

```js
const express = require("express");
const { createExpressHandler } = require("@pagaqr/express");
const { createFetchRoutes, createNoticeRoute } = require("pagaqr/fetch");

const app = express();
const options = { storeOrigin: "https://tienda.example" };
const routes = createFetchRoutes(pagaqr, { storeOrigin: options.storeOrigin, authorizeOrderAccess, logger });
const notice = createNoticeRoute(pagaqr);

app.post("/api/pagaqr/notice", createExpressHandler((request) => notice(request), options));
app.all("/api/pagaqr/charge", createExpressHandler(routes.charge, options));
app.all("/api/pagaqr/orders/:id/status", createExpressHandler((request, req) => routes.status(request, req.params.id), options));
app.all("/api/pagaqr/orders/:id/qr", createExpressHandler((request, req) => routes.qr(request, req.params.id), options));

app.use(express.json()); // el resto de la tienda, después
```

Usa `app.all` en las rutas del checkout para que un método no permitido
reciba el `405` con `Allow` de la ruta Fetch, y no el `404` de Express.

El paquete es ESM sin `await` de nivel superior, así que se carga con
`require` desde CommonJS en Node 24 o posterior.

## Diagnóstico: cuerpo ya consumido

Si un middleware anterior leyó el cuerpo, el puente no llama a la ruta y pasa
a `next` un `BodyAlreadyConsumedError` con `code: "PAGAQR_BODY_CONSUMED"` y
estado 500. Ningún aviso se aplica.

Para corregirlo:

1. Busca en el registro de errores el código `PAGAQR_BODY_CONSUMED`.
2. Mueve las rutas de `pagaqr` antes de `app.use(express.json())`,
   `express.urlencoded()`, `express.raw()` o el parser que corresponda.
3. Si el parser se monta en un router padre, monta las rutas de `pagaqr`
   fuera de ese router.

pey reintenta el aviso, así que se aplica cuando el orden queda corregido.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `pnpm --filter @pagaqr/express build` | Compila `dist` con sus tipos |
| `TEST_PROFILE=ligero pnpm vitest run --project express-integracion` | Express real contra las rutas Fetch, pey sintético y PostgreSQL de pruebas |
| `TEST_PROFILE=ligero pnpm vitest run --project repo-ci-tarball tools/tarball-smoke/test/integration/package-entrypoints.test.ts` | Tarball instalado en un consumidor CommonJS limpio, con sus tipos |

La batería de integración usa el [PostgreSQL de pruebas](../../test/compose.postgres.yaml)
con una base desechable por prueba.
