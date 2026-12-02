# Empaquetado híbrido: `pagaqr` más un paquete por integración

- **Status:** accepted
- **Date:** 2026-12-01
- **Deciders:** Jorge Hernández Montero, con un debate técnico a ciegas entre agentes
- **Template version:** 1.1

## Contexto y Problema

PagaQR soporta cuatro motores de base de datos, dos adaptadores HTTP y un
checkout de React. Una tienda solo debe instalar el driver que usa, y un
asistente de IA debe poder instalarlo sin inventar nombres de paquetes.

## Factores de Decisión

- La tienda instala solo lo que usa.
- Una `peerDependency` opcional presente sigue restringiendo las versiones de la
  tienda (npm/cli#9324).
- Un import cruzado entre subrutas rompe `next build` en tiendas sin ese driver.
- Nuestros adaptadores deben usar solo la API pública del SDK.

## Opciones Consideradas

1. **Híbrido** - `pagaqr` con lo que solo usa estándares (núcleo, Fetch, pey) y
   un paquete `@pagaqr/*` por cada integración con su driver como peer
   obligatoria.
2. **Un solo paquete con subrutas** y drivers como peers opcionales.
3. **Todo con scope** (`@pagaqr/core` y demás).

## Decisión

**Opción elegida:** "Híbrido", porque cada rango de versiones restringe solo a
quien eligió esa integración, un driver ausente no puede romper el build, y el
nombre que un asistente adivina primero (`pagaqr`) es el SDK real.

## Consecuencias

### Positivas

- Instalación canónica: `npm i pagaqr @pagaqr/postgres pg`.
- Los adaptadores oficiales prueban que el puerto público basta.
- Versiones independientes con Changesets y un catálogo de combinaciones probadas.

### Negativas

- Más paquetes que publicar y mantener alineados.
- El instalador debe emitir solo combinaciones probadas.

## Confirmación

`test/repo/paquetes.test.ts`, `test/repo/workspace-members.test.ts` y la regla
`produccion-sin-dev-deps` de `.dependency-cruiser.cjs`.
