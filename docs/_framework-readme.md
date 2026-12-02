# Framework de Documentacion

> Framework reutilizable para documentacion tecnica de
> proyectos de software, basado en Diataxis, The Good Docs
> Project y arc42.

---

## Como Empezar

Leer la [Guia de Bootstrap](bootstrap-guide.md) para
instrucciones paso a paso de adopcion.

---

## Que Incluye

```text
docs-framework-exportable/
├── README.md                       # Este archivo
├── bootstrap-guide.md              # Guia de adopcion
├── writing-style-guide.md          # Reglas de formato y redaccion
├── documentation-structure.md      # Organizacion y convenciones
├── fundamentacion-documentacion.md # Marco teorico del framework
├── _docs-readme-template.md        # Template para docs/README.md
├── _architecture-template.md       # Template para docs/architecture.md
├── _simple-doc-template.md         # Template ligero (Tier 2)
├── .markdownlint.jsonc             # Reglas de linting (mover a raiz)
├── .markdownlint-cli2.jsonc        # Runner de linting (mover a raiz)
├── _archive/                       # Documentos retirados (crear al deprecar)
│   └── README.md                   # Indice y como archivar
├── compliance/                     # Cumplimiento normativo (opcional)
│   └── README.md                   # Indice y reglas
├── runbooks/                       # Procedimientos operativos (opcional)
│   ├── README.md                   # Indice y guia
│   └── _template.md                # Template de runbook
├── decisions/                      # ADRs (decisiones arquitectonicas)
│   ├── README.md                   # Indice y guia de ADRs
│   └── adr-template.md            # Template MADR 3.0
├── troubleshooting/                # TSBs (base de conocimiento)
│   ├── README.md                   # Indice y guia de TSBs
│   └── _template.md               # Template de troubleshooting
└── modules/                        # Documentacion de modulos complejos
    ├── README.md                   # Criterios y guia
    ├── _example/                   # Ejemplo completado (referencia)
    │   └── README.md               # README de modulo ficticio
    └── _template/                  # Template completo (Tier 3)
        ├── README.md               # Overview del modulo
        ├── architecture/           # arc42: contexto y componentes
        ├── concepts/               # Diataxis: explicaciones
        ├── guides/                 # Diataxis: how-to guides
        └── reference/              # Diataxis: referencia tecnica
```

---

## Organizacion de docs/

Aplica la regla de [documentation-structure.md](documentation-structure.md)
(*Cuando crear carpetas*): un tema se agrupa en carpeta en cuanto reune **3 o
mas** documentos relacionados; mientras tenga menos, sus documentos
independientes se quedan en la raiz. La raiz de `docs/` conserva siempre:

- el indice (`README.md`) y la arquitectura (`architecture.md`);
- las guias y plantillas del framework;
- las **referencias generales del proyecto** (variables de entorno, entornos
  de despliegue, deuda tecnica);

y, mientras su tema no llegue a 3, las paginas Tier 2 independientes. Al
llegar a 3, todas pasan a su **carpeta tematica**, con su `README.md` indice.
Las carpetas de tipo (`decisions/`, `troubleshooting/`, `runbooks/`,
`compliance/`, `_archive/`) se crean con su primer documento: agrupan un tipo
con plantilla y ciclo de vida propios, el tercer criterio de la guia
(*agrupar documentacion por tema*). Cada carpeta responde a una pregunta del
lector:

| Carpeta | Pregunta | Cuando crearla |
| --- | --- | --- |
| `development/` | ¿Como trabajo en el codigo? | 3+ guias de desarrollo (BD, pruebas, convenciones) |
| `platform/` | ¿Como funciona esta pieza transversal en ejecucion? | 3+ piezas (cache, colas, logs, salud) |
| `modules/` | ¿Como funciona este modulo? | Un modulo cumple 2+ criterios Tier 3 |
| `runbooks/` | ¿Como ejecuto este procedimiento operativo? | El primer runbook |
| `compliance/` | ¿Que exige esta norma y como la cumplimos? | El primer documento de cumplimiento |
| `decisions/` | ¿Por que se decidio asi? | Dia 1 |
| `troubleshooting/` | ¿Como diagnostico este error conocido? | El primer TSB |
| `_archive/` | Lo retirado, hasta eliminarlo | El primer documento deprecado |

Los nombres de `development/` y `platform/` son una sugerencia: lo que importa
es que cada carpeta responda a una sola pregunta. **No crear carpetas vacias.**

---

## Frameworks que lo Respaldan

| Framework | Aporte |
| --- | --- |
| [Diataxis](https://diataxis.fr/) | Tipos de contenido (tutorials, how-to, reference, explanation) |
| [The Good Docs Project](https://www.thegooddocsproject.dev/) | Templates concretos con estructura probada |
| [arc42](https://arc42.org/) | Documentacion de arquitectura tecnica |
| [MADR 3.0](https://adr.github.io/madr/) | Formato de decisiones arquitectonicas |
| [Google SRE](https://sre.google/sre-book/postmortem-culture/) | Cultura postmortem para troubleshooting |

Para la fundamentacion completa, ver
[fundamentacion-documentacion.md](fundamentacion-documentacion.md).

---

## Enfoque por Niveles

No toda funcionalidad requiere el mismo nivel de
documentacion:

| Nivel | Formato | Cuando usar |
| --- | --- | --- |
| **Tier 1** | Seccion inline | Feature trivial, <500 LOC |
| **Tier 2** | Pagina unica (`_simple-doc-template.md`), en su carpeta tematica o en la raiz mientras el tema tenga menos de 3 | Feature simple |
| **Tier 3** | Carpeta completa (`modules/_template/`) | Modulo complejo (2+ criterios) |

---

## Licencia

Este framework es de uso libre. Los frameworks base tienen
sus propias licencias:

- Diataxis: CC BY-SA 4.0
- The Good Docs Project: Open Source
- arc42: Open Source
