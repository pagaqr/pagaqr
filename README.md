# PagaQR

Checkout CoDi verificable para tiendas en línea, sobre el API de
[pey](https://pey.mx). Cada pago queda verificado contra su pedido (monto, cuenta
y una sola entrega) y esos controles se vuelven a probar en cada cambio del
código.

> **Estado:** en desarrollo, versión `0.x`. La API pública todavía puede cambiar.

---

## Qué es

PagaQR es software que cada comercio instala en su propia tienda, con **su**
cuenta de pey, **su** API key y **su** webhook. No hay un servidor de PagaQR en
el camino del pago: no recibe fondos, no guarda llaves y no crea cobros a nombre
de nadie.

CoDi y pey protegen la autorización del pagador y la firma del aviso de pago.
PagaQR protege lo que queda del lado de la tienda: que ese pago corresponda a
_este_ pedido y por _este_ monto, que el pedido se entregue una sola vez, que la
llave no termine en el navegador ni en los logs, y que el siguiente cambio de
código no quite un control sin que nadie lo note.

## Paquetes

| Paquete | Para qué |
| --- | --- |
| `pagaqr` | SDK de servidor: núcleo de decisión, puertos, recorridos completos y adaptadores Fetch y pey |
| `@pagaqr/postgres`, `@pagaqr/mysql`, `@pagaqr/mongodb`, `@pagaqr/dynamodb` | Persistencia atómica en cada motor |
| `@pagaqr/express` | Adaptador HTTP para Express |
| `@pagaqr/checkout-react` | Checkout del comprador (push al celular o QR) |
| `@pagaqr/check` | Solo desarrollo: pruebas por riesgo, pey simulado, mutantes e informe |
| `@pagaqr/mcp` | Instalador para asistentes de IA |

## Instalación

Para dejar una tienda cobrando y comprobar que quedó protegida, sigue el
[inicio rápido](docs/inicio-rapido.md): una receta por escenario, cada una
corrida desde un clon limpio.

La instalación instala solo lo que la tienda usa. Por ejemplo, con Next.js y
PostgreSQL:

```bash
npm i pagaqr @pagaqr/postgres pg
npm i -D @pagaqr/check
```

## Desarrollo

Requisitos: Node.js 26.14.0 (`.node-version`) y pnpm 12.25.1.

```bash
pnpm install --frozen-lockfile
pnpm verify        # lint, tipos, fronteras de arquitectura, catálogo y pruebas
```

Las pruebas corren por perfil de ejecución (`TEST_PROFILE`), con `ligero` por
defecto. Detalle en [test/README.md](test/README.md).

## Documentación

- [Índice de la documentación](docs/README.md)
- [Arquitectura](docs/architecture.md)
- [Decisiones de arquitectura (ADR)](docs/decisions/README.md)
- [Cómo trabajan los carriles de desarrollo](docs/development/carriles.md)
- [Versiones de dependencias](docs/development/versiones.md)

## Reportar errores

Consulta [cómo contribuir](CONTRIBUTING.md) y abre un reporte con la
[plantilla de errores](https://github.com/pagaqr/pagaqr/issues/new?template=bug.md).
Para pedir una mejora, abre un [issue](https://github.com/pagaqr/pagaqr/issues/new)
y describe el resultado que necesitas. En un reporte de error incluye
versión, resultado esperado y observado, y pasos con datos
sintéticos. Se aceptan reportes en español e inglés. Usa el
[canal privado de seguridad](SECURITY.md) para vulnerabilidades.

## English summary

PagaQR is a server-side SDK for stores that accept CoDi payments through
pey. Stores use their own provider account and database. The SDK verifies
payment evidence against the order, records a single confirmation and
queues fulfillment. See the [SDK guide](packages/pagaqr/README.md) and
[security policy](SECURITY.md).

## Licencia

[Apache-2.0](LICENSE). Ver también [NOTICE](NOTICE).
