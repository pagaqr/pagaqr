# Arquitectura hexagonal con núcleo funcional

- **Status:** accepted
- **Date:** 2026-12-01
- **Deciders:** Jorge Hernández Montero, con un debate técnico a ciegas entre agentes
- **Template version:** 1.1

## Contexto y Problema

Los controles que hacen valioso a PagaQR (cotejo exacto del monto, una sola
confirmación, firma verificada) viven en la lógica de decisión del pago. Esa
lógica debe poder probarse sin red ni base de datos, y el SDK debe poder
conectarse a varios frameworks, motores y pasarelas sin reescribirse.

## Factores de Decisión

- Probar la decisión del pago con valores, sin dobles.
- Agregar adaptadores (frameworks, motores, pasarelas) sin tocar el núcleo.
- Que las fronteras se puedan verificar con herramientas, no con disciplina.
- No añadir ceremonia que no aporte pruebas.

## Opciones Consideradas

1. **Hexagonal completa con núcleo funcional** - puertos formales de entrada y
   salida, y una función de decisión pura dentro.
2. **Clean Architecture** - el mismo aislamiento con interactors, presenters y
   cuatro círculos.
3. **Capas tradicionales o Vertical Slice** - menos estructura, pero la lógica
   queda acoplada a la base de datos o repartida entre rebanadas.

## Decisión

**Opción elegida:** "Hexagonal completa con núcleo funcional", porque aísla la
lógica crítica para probarla con valores, admite un adaptador por tecnología y
no impone la ceremonia de Clean a una librería cuyo núcleo es una función de
decisión.

## Consecuencias

### Positivas

- El núcleo se prueba y se muta en segundos, sin infraestructura.
- Cada adaptador nuevo pasa una suite de contrato compartida.
- La persistencia expone operaciones atómicas, no un par leer y guardar.

### Negativas

- Más interfaces que mantener que en una arquitectura por capas.
- La confirmación única solo se acredita contra la base real: el núcleo no basta.

## Confirmación

`pnpm lint:arch` y `tools/arch-mutants/` (ver
[ADR 0003](0003-fronteras-con-dependency-cruiser.md)).

## Información Adicional (opcional)

### Referencias

- Alistair Cockburn, *Hexagonal Architecture* (2005).
- Gary Bernhardt, *Functional Core, Imperative Shell* (2012).
- Mark Seemann, *Functional architecture is Ports and Adapters* (2016).
