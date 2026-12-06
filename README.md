# PagaQR

PagaQR es un SDK para cobrar con CoDi en una tienda en línea mediante pey.\
La tienda usa su propia cuenta de pey, servidor y base de datos.\
El SDK coteja el pago con el pedido y registra una sola confirmación.

> Borrador de entrega para revisión.

## Instalación

Para dejar una tienda cobrando y comprobar que quedó protegida, sigue el
[inicio rápido](docs/inicio-rapido.md): una receta por escenario, cada una
corrida desde un clon limpio.

La integración implementada en este corte usa Node.js, Fetch y PostgreSQL.
La plantilla asistida usa Next.js y React. Prepara un entorno de pruebas con
Node.js 26.14.0 y pnpm 12.25.1, según `.node-version` y `package.json`.

Los comandos usan el código del repositorio. La publicación en npm de los
paquetes de la entrega está pendiente. La versión histórica `pagaqr@0.0.1`
corresponde a un corte anterior.

```bash
git clone https://github.com/pagaqr/pagaqr.git
cd pagaqr
pnpm install --frozen-lockfile
```

### Con el MCP

Compila el [servidor MCP](packages/mcp/README.md) desde el clon.

```bash
pnpm --filter @pagaqr/mcp build
```

En tu cliente MCP configura un servidor local por `stdio` con `node` como
comando y estos argumentos. Sustituye ambas rutas por las de tu equipo.

```bash
node /ruta/a/pagaqr/packages/mcp/dist/cli.js --install --project /ruta/a/tienda
```

Consulta `installation_catalog` y ejecuta `apply_installation_template`
con `{"profile":"next-postgres"}`. Abre el README de la carpeta generada
`pagaqr-installation/` para instalar los tarballs de esa misma revisión,
preparar la base y configurar el aviso de privacidad. Si usas credenciales
propias de pey, captúralas en la terminal local según la
[guía del MCP](packages/mcp/README.md#captura-humana-en-desarrollo).

### A mano

Empaca el SDK y PostgreSQL desde la raíz del clon. Empaca también el checkout
si tu tienda usa React. Cada comando imprime el archivo `.tgz` generado.

```bash
paquetes="$(mktemp -d)"
pnpm --filter pagaqr pack --pack-destination "$paquetes"
pnpm --filter @pagaqr/postgres pack --pack-destination "$paquetes"
pnpm --filter @pagaqr/checkout-react pack --pack-destination "$paquetes"
```

Desde la tienda, instala los tarballs del SDK y del adaptador junto con
`pg`. Asigna a `sdk_tgz` y `postgres_tgz` las rutas que imprimió `pack`.

```bash
pnpm add --save-exact "$sdk_tgz" "$postgres_tgz" pg@8.23.1
```

Si usas React, agrega el tarball del checkout. Aplica las migraciones con
el rol dueño y usa un rol de aplicación para atender solicitudes. Monta
las rutas Fetch y prueba primero con el simulador de pey.
[Composición del SDK](packages/pagaqr/README.md#composición) ·
[PostgreSQL](packages/postgres/README.md#prepara-la-base) ·
[Simulador](packages/check/README.md#simulador-de-pey).

## Cobro real de la demo

El **4 de diciembre de 2026** se completó un cobro CoDi por QR de
**$0.01 MXN** de punta a punta. La demo, en modo de prueba, creó el cobro
con el API real de pey. Tras autorizarlo en una app bancaria, el pedido
mostró **Pagado** y la cronología registró la reserva, la emisión y la
confirmación. [Instrucciones para el jurado](docs/jurado.md).

## Seguridad verificable

[@pagaqr/check](packages/check/README.md) ejecuta pruebas nombradas, les
aplica cambios deliberados en una copia de prueba y comprueba la
restauración. El CI guarda el JSON y el texto del corte en
`pagaqr-risk-check-<SHA>`. El informe indica el SHA inspeccionado, la huella
del manifiesto y el resultado de cada control.

El informe de `4b3539a` registra 51 controles y 51 mutaciones detectadas.
Cuatro controles tienen alcance parcial y cuatro riesgos quedan fuera de
cobertura. [Corrida del corte](https://github.com/pagaqr/pagaqr/actions/runs/47468610981).

La [matriz de 34 marcos](docs/compliance/matriz/README.md) describe el
resultado y la evidencia por requisito. [Cómo auditar PagaQR](docs/compliance/como-auditar.md)
explica cómo cotejar las referencias y descargar el artefacto del SHA.


## Paquetes

| Paquete | Estado de este corte |
| --- | --- |
| [`pagaqr`](packages/pagaqr/README.md) | SDK de servidor con adaptadores Fetch y pey. Implementado. |
| [`@pagaqr/postgres`](packages/postgres/README.md) | Persistencia y migraciones en PostgreSQL. Pasa la suite de contrato. |
| [`@pagaqr/checkout-react`](packages/checkout-react/README.md) | Checkout con QR y cobro al celular. Implementado en la demo. |
| [`@pagaqr/check`](packages/check/README.md) | Verificador, simulador y mutaciones para desarrollo y CI. Implementado. |
| [`@pagaqr/mcp`](packages/mcp/README.md) | Diagnóstico local e instalador asistido para Next.js y PostgreSQL. Implementado. |
| [`@pagaqr/mysql`](packages/mysql/README.md) | Persistencia en MySQL. Pasa la suite de contrato. Todavía no está en npm. |
| [`@pagaqr/mongodb`](packages/mongodb/README.md) | Persistencia en MongoDB. Pasa la suite de contrato. Todavía no está en npm. |
| [`@pagaqr/dynamodb`](packages/dynamodb/README.md) | Persistencia en DynamoDB. Pasa la suite de contrato. Todavía no está en npm. |
| [`@pagaqr/express`](packages/express/README.md) | Puente HTTP para montar el SDK en Express, también desde CommonJS. Implementado. Todavía no está en npm. |

La demo también corre en Netlify, en Cloud Run y en Docker Compose, además de Vercel.

## Desarrollo y soporte

- [Documentación](docs/README.md), [arquitectura](docs/architecture.md) y
  [pruebas del repositorio](test/README.md).
- [Contribuir](CONTRIBUTING.md) y [reportar un error](https://github.com/pagaqr/pagaqr/issues/new?template=bug.md).
- [Política y canal privado de seguridad](SECURITY.md).

## Licencia

El código de este repositorio se distribuye bajo la licencia
[Apache-2.0](LICENSE). Consulta también [NOTICE](NOTICE).
