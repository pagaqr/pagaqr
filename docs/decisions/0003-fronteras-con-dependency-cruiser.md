# Fronteras de arquitectura con dependency-cruiser, ESLint y un núcleo aislado

- **Status:** accepted
- **Date:** 2026-12-01
- **Deciders:** Jorge Hernández Montero, con un debate técnico a ciegas entre agentes
- **Template version:** 1.1

## Contexto y Problema

La arquitectura hexagonal ([ADR 0001](0001-arquitectura-hexagonal-con-nucleo-funcional.md))
solo protege si sus fronteras se cumplen siempre, también cuando un asistente
de IA cambia el código. Una frontera que nadie verifica se rompe en silencio.

## Factores de Decisión

- Detectar imports prohibidos, también `import type` y caminos transitivos.
- Impedir que el código de producción alcance herramientas de prueba.
- Impedir I/O, entorno y reloj dentro del núcleo, también por alias.
- Demostrar que cada regla falla de verdad ante su violación.

## Opciones Consideradas

1. **Tres capas** - `dependency-cruiser` para el grafo, reglas nativas de ESLint
   para las APIs del núcleo y un `tsconfig` del núcleo sin tipos de Node ni DOM.
2. **`eslint-plugin-boundaries`** - todo en ESLint.
3. **Solo la separación en paquetes.**

## Decisión

**Opción elegida:** "Tres capas", porque cada una caza lo que las otras no ven
(el grafo transitivo y las `devDependencies`, las APIs globales y los alias que
solo resuelve el compilador). `eslint-plugin-boundaries` queda como respaldo.

## Consecuencias

### Positivas

- Producción nunca alcanza `@pagaqr/check` ni una `devDependency`.
- La orquestación usa puertos. La herramienta bloquea caminos directos y
  transitivos hacia los adaptadores y la composición, incluso por el barril.
  ESLint exige destinos literales en los imports dinámicos del SDK para
  que también aparezcan en ese grafo.
- Cada regla tiene mutantes y un contrapeso en `tools/arch-mutants/`.

### Negativas

- Dos herramientas que configurar en vez de una.
- `dependency-cruiser` debe ver `dist/` para resolver los paquetes: excluirlo
  descartaría en silencio las dependencias que una regla tiene que ver.

## Confirmación

`pnpm lint:arch` en el CI (job `arquitectura`) y
`pnpm vitest run --project arch-mutants`.
