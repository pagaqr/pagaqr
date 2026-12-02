# Registro de Decisiones Arquitectonicas (ADR)

> **Estandar:** [MADR 3.0](https://adr.github.io/madr/)
> **Ultima actualizacion:** 2026-12-01

## Tabla de Contenidos

1. [Que es un ADR](#que-es-un-adr)
2. [Cuando Crear un ADR](#cuando-crear-un-adr)
3. [Como Crear un ADR](#como-crear-un-adr)
4. [Indice de Decisiones](#indice-de-decisiones)
5. [Estados Posibles](#estados-posibles)

---

## Que es un ADR

Un **Architecture Decision Record (ADR)** documenta una decision tecnica
significativa junto con su contexto y consecuencias.

### Beneficios

| Beneficio         | Descripcion                                    |
| ----------------- | ---------------------------------------------- |
| **Transparencia** | Todos entienden el "por que" de las decisiones |
| **Onboarding**    | Nuevos desarrolladores comprenden el historial |
| **Consistencia**  | Evita rediscutir decisiones ya tomadas         |
| **Auditoria**     | Registro historico de evolucion arquitectonica |

---

## Cuando Crear un ADR

**Crear ADR cuando:**

- Se elige una tecnologia, framework o libreria
- Se decide diferir o no implementar una feature
- Se define un patron arquitectonico
- Se toma una decision que afecta multiples modulos
- Se cambia una decision anterior (superseded)

**NO crear ADR para:**

- Decisiones triviales o reversibles facilmente
- Cambios de implementacion sin impacto arquitectonico
- Bugs o fixes puntuales

---

## Como Crear un ADR

### Paso 1: Copiar Template

```bash
cp docs/decisions/adr-template.md docs/decisions/NNNN-titulo-descriptivo.md
```

### Paso 2: Nombrar el Archivo

**Formato:** `NNNN-kebab-case-titulo.md`

- `NNNN`: Numero secuencial (0000, 0001, 0002...)
- Titulo: Descripcion corta en kebab-case

**Ejemplos:**

- `0001-defer-cart-module.md`
- `0002-use-orm-over-alternative.md`
- `0003-implement-hexagonal-architecture.md`

### Paso 3: Completar Secciones

Ver template en: `adr-template.md`

**Extension esperada:** 1-2 paginas, lectura de ~5 minutos.

| Seccion | Profundidad |
| --- | --- |
| Contexto y Problema | 2-3 oraciones. Valor neutral, solo hechos |
| Factores de Decision | 3-6 items concretos |
| Opciones Consideradas | 2-4 opciones. Nombre + 1 linea de descripcion |
| Decision | 1-3 oraciones. El "por que", no el "como" |
| Consecuencias | 2-4 items por lado. **Nunca omitir negativas** |
| Confirmacion | 1-2 oraciones. Como se valida cumplimiento |
| Informacion Adicional | Opcional. Links, no contenido extenso |

**Anti-patrones comunes:**

| Anti-patron | Sintoma | Solucion |
| --- | --- | --- |
| **Mega-ADR** | Mas de 3 paginas, diagramas extensos | Dividir en multiples ADRs o mover detalles a docs separados |
| **Fairy Tale** | Solo consecuencias positivas, sin alternativas | Siempre documentar opciones rechazadas y trade-offs |
| **Blueprint** | Instrucciones de implementacion paso a paso | El ADR registra la decision, no el como implementarla |

### Paso 4: Revisar y Aprobar

1. Crear PR con el nuevo ADR
2. Solicitar revision del equipo
3. Cambiar status a `accepted` cuando se apruebe

---

## Indice de Decisiones

| ID                               | Titulo                     | Estado   | Fecha      |
| -------------------------------- | -------------------------- | -------- | ---------- |
| [0001](0001-arquitectura-hexagonal-con-nucleo-funcional.md) | Arquitectura hexagonal con núcleo funcional | accepted | 2026-12-01 |
| [0002](0002-empaquetado-hibrido.md) | Empaquetado híbrido: `pagaqr` más un paquete por integración | accepted | 2026-12-01 |
| [0003](0003-fronteras-con-dependency-cruiser.md) | Fronteras con dependency-cruiser, ESLint y un núcleo aislado | accepted | 2026-12-01 |

---

## Estados Posibles

| Estado       | Descripcion                                            |
| ------------ | ------------------------------------------------------ |
| `proposed`   | Decision propuesta, pendiente de revision              |
| `accepted`   | Decision aprobada y vigente                            |
| `deprecated` | Decision ya no aplica pero se mantiene como referencia |
| `superseded` | Reemplazada por otra ADR (indicar cual)                |

### Ciclo de Vida

```mermaid
stateDiagram-v2
    [*] --> proposed
    proposed --> accepted: Aprobado
    proposed --> [*]: Rechazado
    accepted --> deprecated: Ya no aplica
    accepted --> superseded: Nueva decision
    deprecated --> [*]
    superseded --> [*]
```

---

## Referencias

- [MADR - Markdown Any Decision Records](https://adr.github.io/madr/)
- [ADR GitHub Organization](https://adr.github.io/)
- [AWS ADR Best Practices](https://aws.amazon.com/blogs/architecture/master-architecture-decision-records-adrs-best-practices-for-effective-decision-making/)
- [Guia de Estilo](../writing-style-guide.md)
- [Estructura de Documentacion](../documentation-structure.md)
