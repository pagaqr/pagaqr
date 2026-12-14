# PagaQR

![Logo de PagaQR: un código QR con una palomita verde](.github/assets/pagaqr-logo.svg)

**[Página del proyecto](https://pagaqr.github.io)** ·
[Demo en vivo](https://pagaqr-demo.vercel.app/) ·
[Video de 2:50 minutos](https://pagaqr.github.io/pagaqr-video.mp4)

PagaQR es un SDK de código abierto para cobrar con CoDi en una tienda en línea mediante pey.\
La tienda usa su propia cuenta de pey, servidor y base de datos.\
El SDK coteja el pago con el pedido y registra una sola confirmación.

## Pruébalo tú mismo

1. **Abre la demo en vivo:** [pagaqr-demo.vercel.app](https://pagaqr-demo.vercel.app/).
   [Cómo hacer el pago de un centavo](docs/jurado.md).
2. **Agrégalo a tu tienda con un comando.** Lo corre una persona en su
   terminal: captura las llaves de pey con entrada oculta, prepara la base y
   publica en Vercel. [Tienda nueva con el instalador](docs/inicio-rapido.md#tienda-nueva-con-el-instalador-mcp).

   ```sh
   npx -y -p @pagaqr/mcp pagaqr-setup
   ```

3. **Revisa el código abierto:** este repositorio, con licencia
   [Apache-2.0](LICENSE).

## Cobro real de la demo

La demo cobra con el API de pey en su ambiente productivo, con la cuenta de
prueba que pey autorizó para la demo: el dinero es real. El
**4 de diciembre de 2026** se completó un cobro CoDi por QR de
**$0.01 MXN** de punta a punta. Tras autorizarlo en una app bancaria, el
pedido mostró **Pagado** y la cronología registró la reserva, la emisión y la
confirmación.

## Canales de CoDi

PagaQR cobra por **QR** y por **notificación push** al celular del comprador.
No agrega comisión. Confirma en cuanto llega el aviso firmado de pey y lo
coteja con su API; si el aviso no llega, la tienda consulta los movimientos de
su cuenta cada minuto.

El **enlace de pago** de pey queda fuera de este corte. Según su API, un pago
por enlace puede hacerse con tarjeta o con CoDi, admite propina y comisión al
pagador, y la creación del enlace no permite limitarlo a CoDi. PagaQR solo
confirma pagos CoDi por el monto exacto del pedido, así que un pago por
enlace con tarjeta o con propina quedaría como incidencia en lugar de
confirmarse. [Decisión de pago](packages/pagaqr/src/core/decision.ts).

## Seguridad verificable

[@pagaqr/check](packages/check/README.md) ejecuta pruebas nombradas, les
aplica cambios deliberados en una copia de prueba y comprueba la
restauración. El CI guarda el JSON y el texto del corte en
`pagaqr-risk-check-<SHA>`. El informe indica el SHA inspeccionado, la huella
del manifiesto y el resultado de cada control.

El informe de `46b747c` registra 52 controles y 52 mutaciones detectadas.
Cubre 51 riesgos, cuatro de ellos con una parte externa, y deja cuatro fuera
de cobertura. [Corrida del corte](https://github.com/pagaqr/pagaqr/actions/runs/47727570828).

Además, la demo se atacó en ejecución, montada en local, con más de 130 intentos
reales: pedidos ajenos, avisos falsos (incluso firmados con el secreto),
carreras, privilegios de la base y arranque con configuración peligrosa. Lo
que se encontró ya está corregido o registrado como residuo.
[Pentest local](docs/security/pentest-local.md).

**Cumplimiento propio: 755 de 849 requisitos (88.9 %).** De ellos, 511 se
cumplen y 244 se habilitan para la tienda, cada uno con el archivo, la prueba
o el comando que lo demuestra. La [matriz de 34 marcos](docs/compliance/matriz/README.md)
publica también lo que falta. [Cómo auditar PagaQR](docs/compliance/como-auditar.md)
explica cómo cotejar las referencias y descargar el artefacto del SHA.

## Instalación

Los paquetes están en npm con procedencia verificable: `pagaqr`,
`@pagaqr/postgres`, `@pagaqr/checkout-react`, `@pagaqr/check` y `@pagaqr/mcp`
en la 0.8.0. [Evidencia de la publicación](docs/security/evidencia/publicacion-0.8.0.md).
Los adaptadores de MySQL, MongoDB, DynamoDB y Express todavía no están en
npm y se instalan desde el repositorio.

### Con el instalador

La plantilla asistida usa Next.js, React y PostgreSQL. Sigue
[Tienda nueva con el instalador](docs/inicio-rapido.md#tienda-nueva-con-el-instalador-mcp).

### A mano

Instala el SDK y el adaptador de PostgreSQL en un servidor Node.js 24 o
posterior. Si tu tienda usa React, agrega el checkout.

```sh
pnpm add pagaqr @pagaqr/postgres pg
pnpm add @pagaqr/checkout-react
```

Aplica las migraciones con el rol dueño y usa un rol de aplicación para
atender solicitudes. Monta las rutas Fetch y prueba primero con el simulador
de pey. [Composición del SDK](packages/pagaqr/README.md#composición) ·
[PostgreSQL](packages/postgres/README.md#prepara-la-base) ·
[Simulador](packages/check/README.md#simulador-de-pey).

El [inicio rápido](docs/inicio-rapido.md) tiene una receta por escenario
(Vercel, Docker Compose, Cloud Run, Netlify y Express), cada una corrida
desde un clon limpio.

### Desde el repositorio

Para desarrollar o usar los adaptadores que aún no están en npm, prepara
Node.js 26.14.0 y pnpm 12.25.1, según `.node-version` y `package.json`.

```bash
git clone https://github.com/pagaqr/pagaqr.git
cd pagaqr
pnpm install --frozen-lockfile
```

Para instalar un paquete del clon en tu tienda, empácalo con
`pnpm --filter <paquete> pack --pack-destination <carpeta>` e instala el
`.tgz` que imprime.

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
