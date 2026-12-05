# Adaptador de Express

> Ficha de `@pagaqr/express`: framework, montaje, comandos, capacidades y
> evidencia. El detalle de uso vive en el
> [README del paquete](../../packages/express/README.md).
>
> **Última actualización:** 2026-12-04

---

## Resumen

| Campo | Valor |
| --- | --- |
| Framework | `express` (peer), versión probada 5.3.0 del catálogo (`pnpm-workspace.yaml`) |
| Batería | `express-integracion` (`packages/express/test/integration/`) |
| Persistencia de la batería | PostgreSQL de pruebas, con el adaptador de referencia |
| Módulos | ESM sin `await` de nivel superior; carga con `require` desde CommonJS en Node 24 o posterior |

## Preparación y cuenta

Express no necesita cuenta propia: usa la persistencia que la tienda compone
para el SDK. La preparación es el orden de middleware: las rutas de `pagaqr`
van **antes** de `express.json()` y de cualquier otro parser de cuerpo
([orden de middleware](../../packages/express/README.md#orden-de-middleware)).

## Comandos

| Orden | Para qué |
| --- | --- |
| `pnpm --filter @pagaqr/express build` | Compila `dist` con sus tipos |
| `TEST_PROFILE=ligero pnpm vitest run --project express-integracion` | Express real contra las rutas Fetch, pey sintético y PostgreSQL de pruebas |
| `TEST_PROFILE=ligero pnpm vitest run --project repo-ci-tarball tools/tarball-smoke/test/integration/package-entrypoints.test.ts` | Tarball instalado en un consumidor CommonJS limpio |

## Capacidades efectivas

- Monta las rutas Fetch de `pagaqr` sin reimplementarlas: cobro, estado, QR
  y aviso.
- Entrega al receptor los bytes crudos del aviso, con límite de cuerpo y
  plazo de lectura, y falla cerrado si un parser ya consumió el cuerpo.
- Usa el `storeOrigin` configurado como autoridad; el encabezado `Host` no la
  cambia.
- No toca el puerto de persistencia: sus capacidades son las del motor que
  componga la tienda.

## Evidencia

| Entorno | Estado |
| --- | --- |
| Node 26.14.0, macOS (local) | Pendiente de registrar en el PR |
| Node 24.18.0 | Pendiente del CI del PR |
| CI en Linux | Pendiente del CI del PR |
