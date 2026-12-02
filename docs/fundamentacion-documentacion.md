# Fundamentacion de la Documentacion

> Justificacion teorica de la arquitectura de `docs/`,
> respaldada por frameworks y fuentes de la industria.

---

## Tabla de Contenidos

1. [El Problema](#el-problema)
2. [Vision General de docs/](#vision-general-de-docs)
3. [Template de Modulos](#template-de-modulos-diataxis--good-docs--arc42)
4. [Guias de Documentacion](#guias-de-documentacion)
5. [Decisiones Arquitectonicas](#decisiones-arquitectonicas-adrs)
6. [Troubleshooting](#troubleshooting-tsbs)
7. [Enfoque por Niveles](#enfoque-por-niveles-de-documentacion)
8. [Resumen](#resumen)
9. [Referencias](#referencias)

---

## El Problema

### Por que necesitamos un framework de documentacion

La documentacion tecnica es frecuentemente tratada como un
"despues" del desarrollo. El resultado: modulos complejos
con documentacion incompleta, desorganizada o inexistente.

**Consecuencias reales:**

- Nuevos desarrolladores tardan semanas en entender el codigo
- Se repiten errores que ya fueron resueltos
- El conocimiento queda en la cabeza de pocas personas
- Cuando esas personas se van, el conocimiento se pierde

**La solucion no es "documentar mas"**, sino **documentar
mejor** con una estructura probada.

---

## Vision General de docs/

La arquitectura de `docs/` esta compuesta por subsistemas
especializados, cada uno respaldado por frameworks o
practicas reconocidas de la industria.

```mermaid
graph TB
    subgraph docs["docs/"]
        WSG[writing-style-guide]
        DS[documentation-structure]
        MOD[modules/_template/]
        DEC[decisions/]
        TSB[troubleshooting/]
        ROOT[Docs de raiz]
    end

    WSG -.->|reglas de formato| MOD
    WSG -.->|reglas de formato| DEC
    WSG -.->|reglas de formato| TSB
    WSG -.->|reglas de formato| ROOT

    DS -.->|estructura y naming| MOD
    DS -.->|estructura y naming| DEC
    DS -.->|estructura y naming| TSB
    DS -.->|estructura y naming| ROOT
```

### Mapeo de Subsistemas

| Subsistema | Rol | Framework / Fuente |
| --- | --- | --- |
| `modules/_template/` | Documentacion exhaustiva de modulos complejos | Diataxis + Good Docs + arc42 |
| `decisions/` | Registro de decisiones arquitectonicas | MADR 3.0 (Michael Nygard, 2011) |
| `troubleshooting/` | Base de conocimiento de problemas | Google SRE Postmortem + Good Docs |
| `writing-style-guide.md` | Reglas de formato y redaccion | Google Markdown Style Guide + docs-as-code |
| `documentation-structure.md` | Organizacion, naming y herramientas | Convenciones web + Google Style Guide |
| Docs de raiz | Documentacion ligera por feature | Red Hat Modular Docs + Diataxis |

Cada subsistema tiene un proposito especifico y se consulta
en momentos distintos del ciclo de desarrollo. Las guias
(`writing-style-guide.md` y `documentation-structure.md`)
son transversales: aplican a todos los demas subsistemas.

---

## Template de Modulos: Diataxis + Good Docs + arc42

El template de `modules/_template/` es una **implementacion
hibrida** basada en tres frameworks reconocidos.

### Por que una combinacion hibrida

Al evaluar cada framework individualmente se encuentra que
**ninguno cubre todas las necesidades** de documentar
modulos de software:

- **Diataxis** organiza el contenido magistralmente, pero
  no provee templates listos para usar
- **Good Docs** tiene templates excelentes, pero no aborda
  arquitectura tecnica
- **arc42** documenta arquitectura a fondo, pero esta
  disenado para sistemas completos, no modulos

### Framework 1: Diataxis

**Origen:** [diataxis.fr](https://diataxis.fr/)
**Creador:** Daniele Procida (durante su trabajo en Django)
**Desde:** 2017

Diataxis reconoce que los usuarios buscan documentacion por
**4 razones diferentes**, cada una con un tipo de contenido
distinto:

```mermaid
quadrantChart
    title Los 4 Tipos de Documentacion
    x-axis Practico --> Teorico
    y-axis Estudiando --> Trabajando
    quadrant-1 Explicacion
    quadrant-2 Tutoriales
    quadrant-3 Guias How-to
    quadrant-4 Referencia
```

| Tipo | Orientacion | Pregunta que responde |
| --- | --- | --- |
| **Tutoriales** | Aprendizaje | "Como empiezo?" |
| **Guias How-to** | Tarea | "Como hago X?" |
| **Referencia** | Informacion | "Que opciones existen?" |
| **Explicacion** | Comprension | "Por que funciona asi?" |

**Adoptantes:** Django, Python, Cloudflare, Gatsby,
Canonical/Ubuntu, Joomla.

**Aporte:** Estructura de carpetas `guides/`, `reference/`,
`concepts/`.

### Framework 2: The Good Docs Project

**Origen:** [thegooddocsproject.dev](https://www.thegooddocsproject.dev/)
**Creador:** Comunidad global de +75 escritores tecnicos
**Desde:** 2019

Good Docs provee templates probados que resuelven problemas
concretos:

| Problema | Solucion Good Docs |
| --- | --- |
| "No se que secciones incluir" | Templates con estructura predefinida |
| "No se como empezar" | Ejemplos concretos con texto de muestra |
| "No se si esta completo" | Listas de verificacion por tipo |
| "Cada quien documenta diferente" | Estandar unificado |

**Packs disponibles:** Core Pack (README, API Reference,
How-to, Concepts) y Community Pack (Contributing, Code of
Conduct, Governance).

**Aporte:** Formato interno de cada archivo (secciones,
estructura, listas de verificacion).

### Framework 3: arc42

**Origen:** [arc42.org](https://arc42.org/)
**Creadores:** Dr. Peter Hruschka & Dr. Gernot Starke
**Desde:** 2005 (+20 anos en la industria)

arc42 define **12 secciones** para documentar arquitectura.
De estas, adaptamos las mas relevantes para modulos:

```mermaid
flowchart TB
    subgraph arc42["Secciones arc42 adaptadas"]
        S1[1. Introduccion]
        S2[2. Restricciones]
        S3[3. Contexto]
        S4[4. Estrategia]
        S5[5. Componentes]
        S6[6. Flujos Runtime]
    end

    S1 --> O[overview.md]
    S2 --> O
    S3 --> O
    S4 --> O
    S5 --> C[components.md]
    S6 --> F[flows/]
```

**Adoptantes:** INNOQ, ZEISS Digital Innovation, Neo4j.
La certificacion **iSAQB** ensena arc42 como estandar.

**Aporte:** Carpeta `architecture/` con subcarpetas
(overview, components, flows).

### Mapeo Final: Estructura Hibrida

```mermaid
flowchart TB
    subgraph Template["Estructura del Template"]
        R[README.md]
        subgraph Arch["architecture/"]
            A1[overview.md]
            A2[components.md]
            A3[flows/]
        end
        subgraph Content["Contenido"]
            C1[concepts/]
            C2[guides/]
            C3[reference/]
        end
    end

    D[Diataxis] -.-> C1
    D -.-> C2
    D -.-> C3

    G[Good Docs] -.-> R
    G -.-> C1
    G -.-> C2
    G -.-> C3

    Arc[arc42] -.-> A1
    Arc -.-> A2
    Arc -.-> A3
```

---

## Guias de Documentacion

Dos documentos transversales rigen como se escribe y
organiza toda la documentacion del proyecto.

### writing-style-guide.md

**Por que existe:** Las reglas de formato y redaccion se
alinean con el
[Google Markdown Style Guide](https://google.github.io/styleguide/docguide/style.html)
y el principio docs-as-code.

**Contenido clave:**

- **Regla de Oro** (referencias vs codigo): Bloques de mas
  de 20 lineas deben ser referencias al codigo fuente.
  Ataca la causa principal de documentacion desactualizada.
- **Convencion de idioma**: Espanol para contenido, ingles
  para nombres tecnicos.
- **Formato Markdown**: Headers, listas, tablas, enlaces,
  codigo inline, espaciado, longitud de lineas.
- **Diagramas Mermaid**: Limites de nodos, tipos comunes.
- **Imagenes**: SVG para diagramas, PNG para screenshots,
  alt text obligatorio, naming kebab-case.

**Fuentes:** Google Markdown Style Guide, Google Developer
Documentation Style Guide (imagenes).

### documentation-structure.md

**Por que existe:** Las convenciones de naming y estructura
siguen estandares web (kebab-case para URLs, `README.md` en
mayusculas por convencion universal) y practicas de
organizacion documentadas por la industria.

**Contenido clave:**

- **Convenciones de nombres**: kebab-case, excepciones
  documentadas (`README.md`, `CHANGELOG.md`).
- **Estructura de carpetas**: Criterio cuantitativo para
  crear carpetas (3+ archivos relacionados).
- **Politica de deprecacion**: Progresiva (banner →
  `docs/_archive/` → eliminacion). Inspirada en Grafana
  Writers' Toolkit.
- **Herramientas**: markdownlint-cli2 para linting, lychee
  para validacion de enlaces.
- **Checklist pre-commit**: Verificacion antes de commit.

**Fuentes:** Google Style Guide, Grafana Writers' Toolkit,
markdownlint, lychee.

---

## Decisiones Arquitectonicas (ADRs)

### Por que registrar decisiones

Michael Nygard establecio el formato ADR en 2011 con un
principio simple: las decisiones arquitectonicas deben
documentarse junto al codigo que afectan.

**Beneficios documentados:**

| Beneficio | Descripcion |
| --- | --- |
| Transparencia | Todos entienden el "por que" de las decisiones |
| Onboarding | Nuevos desarrolladores comprenden el historial |
| Consistencia | Evita rediscutir decisiones ya tomadas |
| Auditoria | Registro historico de evolucion arquitectonica |

**Adopcion en la industria:**

- **AWS**: Publica guia de best practices para ADRs
- **Google Cloud**: Documenta ADRs como practica
  recomendada de arquitectura
- **Microsoft Azure**: Well-Architected Framework incluye
  ADRs como componente clave

### Por que MADR 3.0

El proyecto adopta **Markdown Any Decision Records (MADR)**
version 3.0 por sobre otros formatos:

| Criterio | MADR 3.0 | Nygard original |
| --- | --- | --- |
| Formato | Markdown nativo | Texto plano |
| Estructura | Flexible, secciones opcionales | Fija (4 secciones) |
| Comunidad | Mantenido activamente | Sin mantenimiento |
| Pragmatismo | Secciones opcionales | Todo obligatorio |

### Concepts vs ADRs

Ambos documentan decisiones tecnicas pero con propositos
distintos:

| Dimension | Concept Doc | ADR |
| --- | --- | --- |
| Proposito | Construir comprension | Registrar una decision |
| Alcance | Amplio: dominio, patron | Estrecho: una decision |
| Temporalidad | Evoluciona | Inmutable (se supersede) |
| Pregunta | "Como funciona X?" | "Por que elegimos X?" |

**Fuentes:** MADR (adr.github.io), Michael Nygard (2011),
AWS ADR Best Practices, Google Cloud ADR Overview,
Microsoft Azure Well-Architected Framework.

---

## Troubleshooting (TSBs)

### Inspiracion

El template de Troubleshooting Bulletins (TSBs) combina
dos influencias:

1. **Google SRE Postmortem Culture**: El libro Site
   Reliability Engineering de Google establece que
   documentar incidentes (y sus soluciones fallidas) es
   esencial para prevenir recurrencias.
2. **Good Docs Project**: Su template de Troubleshooting
   provee una estructura base para documentar problemas
   y soluciones.

### Valor diferencial: Soluciones Descartadas

Lo que distingue los TSBs es la seccion **"Soluciones
Descartadas"**. Inspirada en la cultura postmortem, evita
que equipos repitan soluciones que ya se probaron y
fallaron.

### Sistema de indexacion

Los TSBs usan un sistema triple de busqueda:

| Metodo | Proposito |
| --- | --- |
| **Por sintoma** | Mensajes de error exactos para busqueda |
| **Por modulo** | Agrupacion logica por area del sistema |
| **Por tags** | Correlacion entre problemas relacionados |

Este enfoque optimiza el tiempo de diagnostico: un
desarrollador puede buscar un mensaje de error exacto y
encontrar el TSB relevante en segundos.

**Fuentes:** Google SRE - Postmortem Culture,
Good Docs Project - Troubleshooting Template.

---

## Enfoque por Niveles de Documentacion

No toda funcionalidad requiere el mismo nivel de
documentacion. El framework define tres niveles (tiers)
basados en la complejidad:

### Los Tres Niveles

| Nivel | Formato | Cuando usar | Ejemplo |
| --- | --- | --- | --- |
| **Tier 1** | Seccion inline | Feature trivial, <500 LOC | Nota en doc existente |
| **Tier 2** | Pagina unica | Feature simple, sin API compleja | `redis.md`, `cron.md` |
| **Tier 3** | Carpeta completa | Modulo complejo (2+ criterios) | `modules/auth/` |

### Criterios para Tier 3

Un modulo requiere carpeta completa cuando cumple **2 o
mas** de:

- Mas de 2,000 lineas de codigo
- Mas de 100 tests
- Mas de 5 endpoints publicos
- Mas de 10 variables de configuracion
- Alta complejidad de dominio

### Respaldo teorico

| Fuente | Aporte |
| --- | --- |
| **Red Hat Modular Docs** | 3 tipos de modulos que se combinan segun complejidad |
| **Diataxis** | Filosofia incremental: empezar por lo minimo necesario |
| **Good Docs Project** | Core Pack como nivel minimo, packs adicionales segun necesidad |

El principio comun: **documentar proporcionalmente a la
complejidad**. Ni sub-documentar (perdida de conocimiento)
ni sobre-documentar (mantenimiento imposible).

---

## Resumen

| Necesidad | Diataxis | Good Docs | arc42 | MADR | SRE | Este Framework |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| Tipos de contenido | ✅ | ⚠️ | ❌ | ❌ | ❌ | ✅ |
| Templates concretos | ❌ | ✅ | ⚠️ | ❌ | ❌ | ✅ |
| Arquitectura tecnica | ❌ | ❌ | ✅ | ❌ | ❌ | ✅ |
| Decisiones | ❌ | ❌ | ⚠️ | ✅ | ❌ | ✅ |
| Troubleshooting | ❌ | ⚠️ | ❌ | ❌ | ✅ | ✅ |
| Documentacion tiered | ⚠️ | ⚠️ | ❌ | ❌ | ❌ | ✅ |

Este framework no reinventa la rueda. Toma lo mejor de **frameworks
probados por la industria** y los combina en una arquitectura
adaptada a las necesidades del proyecto.

---

## Referencias

### Frameworks base

| Framework | URL | Licencia |
| --- | --- | --- |
| Diataxis | [diataxis.fr](https://diataxis.fr/) | CC BY-SA 4.0 |
| The Good Docs | [thegooddocsproject.dev](https://www.thegooddocsproject.dev/) | Open Source |
| arc42 | [arc42.org](https://arc42.org/) | Open Source |

### ADRs y decisiones

- [MADR - About](https://adr.github.io/madr/)
- [Michael Nygard - Documenting Architecture Decisions](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions)
- [AWS - ADR Best Practices](https://aws.amazon.com/blogs/architecture/master-architecture-decision-records-adrs-best-practices-for-effective-decision-making/)
- [Google Cloud - ADR Overview](https://docs.cloud.google.com/architecture/architecture-decision-records)
- [Microsoft Azure - Architecture Decision Record](https://learn.microsoft.com/en-us/azure/well-architected/architect-role/architecture-decision-record)

### Troubleshooting y operaciones

- [Google SRE - Postmortem Culture](https://sre.google/sre-book/postmortem-culture/)
- [Good Docs - Troubleshooting Template](https://www.thegooddocsproject.dev/template)

### Estilo y estructura

- [Google Markdown Style Guide](https://google.github.io/styleguide/docguide/style.html)
- [Google Developer Style Guide - Images](https://developers.google.com/style/images)
- [Grafana - Deprecate or Remove Content](https://grafana.com/docs/writers-toolkit/write/deprecate-remove/)

### Documentacion modular

- [Red Hat Modular Docs](https://redhat-documentation.github.io/modular-docs/)
- [Diataxis - Start Here](https://diataxis.fr/start-here/)
- [Good Docs Project - Templates](https://www.thegooddocsproject.dev/template)
