# Guia de Bootstrap

> Como adoptar este framework de documentacion en un
> proyecto nuevo.

---

## Tabla de Contenidos

1. [Que Contiene este Framework](#que-contiene-este-framework)
2. [Como Adoptar el Framework](#como-adoptar-el-framework)
3. [Orden de Implementacion Recomendado](#orden-de-implementacion-recomendado)
4. [Que Adaptar vs Que Usar Tal Cual](#que-adaptar-vs-que-usar-tal-cual)
5. [Checklist de Bootstrap](#checklist-de-bootstrap)

---

## Que Contiene este Framework

### Estructura

```text
docs/
├── writing-style-guide.md          # Reglas de formato y redaccion
├── documentation-structure.md      # Organizacion, naming, herramientas
├── fundamentacion-documentacion.md # Marco teorico (por que esta estructura)
├── _docs-readme-template.md        # Template para docs/README.md
├── _architecture-template.md       # Template para docs/architecture.md
├── _simple-doc-template.md         # Template para docs de pagina unica
├── .markdownlint.jsonc             # ⚠ MOVER a raiz del proyecto
├── .markdownlint-cli2.jsonc        # ⚠ MOVER a raiz del proyecto
├── _archive/                       # Documentos retirados (con el primero)
│   └── README.md                   # Indice y como archivar
├── compliance/                     # Cumplimiento normativo (opcional)
│   └── README.md                   # Indice y reglas
├── runbooks/                       # Procedimientos operativos (opcional)
│   ├── README.md                   # Indice y guia de uso
│   └── _template.md                # Template de runbook
├── decisions/                      # Registro de Decisiones Arquitectonicas
│   ├── README.md                   # Indice y guia de uso
│   └── adr-template.md            # Template MADR 3.0
├── troubleshooting/                # Base de Conocimiento de Problemas
│   ├── README.md                   # Indice y guia de uso
│   └── _template.md               # Template de troubleshooting
└── modules/                        # Documentacion de Modulos Complejos
    ├── README.md                   # Criterios y guia de uso
    ├── _example/                   # Ejemplo completado (referencia)
    │   └── README.md               # README de modulo ficticio
    └── _template/                  # Template completo con subcarpetas
        ├── README.md
        ├── architecture/           # Contexto, componentes, flujos
        ├── concepts/               # Explicaciones conceptuales
        ├── guides/                 # Guias paso a paso
        └── reference/              # API endpoints, configuracion
```

### Descripcion de Componentes

| Componente | Proposito |
| --- | --- |
| **writing-style-guide.md** | Define como escribir: formato Markdown, convencion de idioma, Regla de Oro (referencias vs codigo), limites de longitud, emojis, diagramas Mermaid |
| **documentation-structure.md** | Define como organizar: kebab-case, estructura de carpetas, politica de deprecacion, herramientas, checklist pre-commit |
| **fundamentacion-documentacion.md** | Justifica por que la estructura es como es, con referencias a frameworks de la industria |
| **_docs-readme-template.md** | Template para el `docs/README.md` del proyecto. Indice central con rutas rapidas y navegacion |
| **_architecture-template.md** | Template para `docs/architecture.md`. Vision arquitectonica del sistema completo |
| **_simple-doc-template.md** | Template ligero para features que no requieren carpeta completa (Tier 2) |
| **.markdownlint.jsonc** | Reglas de linting Markdown con base Prettier. **Debe vivir en la raiz del proyecto**, no en `docs/` |
| **.markdownlint-cli2.jsonc** | Configuracion del runner. **Debe vivir en la raiz del proyecto**, no en `docs/` |
| **decisions/** | Sistema de ADRs basado en MADR 3.0 para registrar decisiones arquitectonicas |
| **troubleshooting/** | Sistema de TSBs para documentar problemas, soluciones y lecciones aprendidas |
| **modules/_template/** | Template completo para modulos complejos, basado en Diataxis + Good Docs + arc42 |
| **modules/_example/** | README de modulo ficticio completado. Referencia de tono y nivel de detalle (no copiar, consultar) |
| **runbooks/** | Procedimientos operativos ligados a alertas o incidentes, con su plantilla (inspirada en los playbooks de Google SRE) |
| **compliance/** | Documentos de cumplimiento normativo: alcance, controles y evidencia |
| **_archive/** | Documentos retirados con banner, hasta su eliminacion (politica de deprecacion) |

---

## Como Adoptar el Framework

### Paso 1: Copiar al proyecto

Copiar el contenido de esta carpeta a la raiz del proyecto
como `docs/`:

```bash
cp -r docs-framework-exportable/ mi-proyecto/docs/
```

Inmediatamente despues:

1. **Mover los archivos de linting a la raiz del proyecto**
   (no deben quedarse en `docs/`):

   ```bash
   mv docs/.markdownlint.jsonc .
   mv docs/.markdownlint-cli2.jsonc .
   ```

   Esto es necesario para que la extension de VS Code y
   `markdownlint-cli2` los detecten automaticamente. Si
   quedan dentro de `docs/`, el linting no funcionara
   correctamente.

2. **Eliminar las guias de adopcion** del destino (no son
   parte del framework operativo):

   ```bash
   rm docs/bootstrap-guide.md docs/README.md
   ```

3. **Retirar los subsistemas que aun no aplican.** Se copiaron
   todos, pero `troubleshooting/`, `modules/`, `runbooks/`,
   `compliance/` y `_archive/` se crean cuando llega su primer
   documento (ver [Orden de Implementacion](#orden-de-implementacion-recomendado)).
   Guarda sus plantillas fuera de `docs/` hasta entonces.

### Paso 2: Crear los documentos iniciales

Copiar los templates y personalizar:

```bash
cp docs/_docs-readme-template.md docs/README.md
cp docs/_architecture-template.md docs/architecture.md
```

**`docs/README.md`** es el **indice central de `docs/`** —
no confundir con el `README.md` de la raiz del proyecto
(que documenta setup, instalacion y ejecucion del codigo).
Personalizar: titulo, rutas rapidas y tabla de documentacion.

Crea tambien **`docs/env-reference.md`**, la referencia de
variables de entorno: la plantilla Tier 2 y la de modulo la
enlazan.

**`docs/architecture.md`** documenta la **vision
arquitectonica del sistema completo**: contexto, stack,
patron arquitectonico, estructura, patrones transversales
y deployment. Este documento es **obligatorio** para todos
los proyectos. Completar al menos las secciones de
Contexto, Stack, Patron Arquitectonico y Estructura al
inicio del proyecto.

### Paso 3: Leer las guias de estilo

Revisar estos dos documentos antes de empezar a escribir:

1. **[writing-style-guide.md](writing-style-guide.md)** -
   Reglas de formato y redaccion
2. **[documentation-structure.md](documentation-structure.md)** -
   Organizacion y convenciones

### Paso 4: Adaptar a las necesidades del proyecto

Ver la seccion [Que Adaptar vs Que Usar Tal Cual](#que-adaptar-vs-que-usar-tal-cual)
para saber que archivos requieren personalizacion.

---

## Orden de Implementacion Recomendado

No adoptar todo a la vez. La filosofia del framework
(inspirada en Diataxis) es **crecimiento incremental**:

### Fase 1: Guias de estilo + linting (Dia 1)

Activar `writing-style-guide.md` y
`documentation-structure.md` desde el inicio. Establecer
las reglas antes de que exista contenido es mucho mas facil
que retroactivamente normalizar documentacion existente.

Verificar que `.markdownlint.jsonc` y
`.markdownlint-cli2.jsonc` esten en la **raiz del
proyecto** (no en `docs/`). Instalar la extension
[markdownlint](https://marketplace.visualstudio.com/items?itemName=DavidAnson.vscode-markdownlint)
en VS Code para validacion en tiempo real. El runner
`markdownlint-cli2` se usa en CLI y CI/CD:

```bash
npx markdownlint-cli2 "**/*.md"
```

### Fase 2: Arquitectura (Dia 1)

Crear `docs/architecture.md` a partir de
`_architecture-template.md`. Completar al menos:

- **Contexto del Sistema** — que es y para quien
- **Stack Tecnologico** — tecnologias elegidas
- **Patron Arquitectonico** — estilo (Hexagonal, Clean,
  etc.) y principios (SOLID, DDD, etc.)
- **Estructura de Alto Nivel** — como se organizan los
  modulos/servicios

Las secciones de Patrones Transversales e Infraestructura
pueden completarse conforme se definan.

### Fase 3: Decisiones (Semana 1)

Empezar a registrar decisiones arquitectonicas en
`decisions/` desde el primer dia del proyecto. La primera
ADR debe ser `0000-use-madr-for-decisions.md` (meta-decision
sobre usar ADRs).

### Fase 4: Troubleshooting (organico)

`troubleshooting/` crece organicamente. Crear el primer
TSB cuando aparezca el primer problema no trivial que
valga la pena documentar. No crear la carpeta vacia.

### Fase 5: Modulos (cuando aplique)

Usar `modules/_template/` solo cuando un modulo cumpla
**2 o mas** de los criterios cuantitativos definidos en
[modules/README.md](modules/README.md):

- Mas de 2,000 lineas de codigo
- Mas de 100 tests
- Mas de 5 endpoints publicos
- Mas de 10 variables de configuracion
- Alta complejidad de dominio

### Fase 6: Carpetas tematicas (cuando la raiz crece)

La raiz de `docs/` conserva el indice, la arquitectura, las
guias del framework, las referencias generales del proyecto y
las paginas Tier 2 independientes cuyo tema aun no llega a 3.
Cuando un tema reune 3 o mas paginas Tier 2, se agrupan en una
carpeta con su `README.md` indice (`development/`,
`platform/`...). Los procedimientos operativos van en
`runbooks/` y el cumplimiento normativo en `compliance/`, desde
el primer documento. Detalle en
[README.md, Organizacion de docs/](README.md#organizacion-de-docs).

> **Principio clave:** No crear carpetas vacias. Dejar
> que la estructura crezca segun la necesidad real.

---

## Que Adaptar vs Que Usar Tal Cual

### Usar tal cual (sin cambios)

Estos archivos son reutilizables directamente:

| Archivo | Razon |
| --- | --- |
| `.markdownlint.jsonc` | Reglas universales de linting. **Mover a raiz del proyecto** |
| `.markdownlint-cli2.jsonc` | Runner universal. **Mover a raiz del proyecto**. Adaptar `ignores` si es necesario |
| `decisions/adr-template.md` | Template MADR 3.0 estandar |
| `troubleshooting/_template.md` | Template generico de TSB |
| `modules/_template/` (todos) | Templates genericos de modulo |
| `modules/_example/` | Ejemplo de referencia (no copiar) |
| `_docs-readme-template.md` | Template para docs/README.md (copiar y personalizar) |
| `_architecture-template.md` | Template para docs/architecture.md (copiar y personalizar) |
| `_simple-doc-template.md` | Template ligero generico |
| `fundamentacion-documentacion.md` | Marco teorico (referencia) |

### Adaptar al proyecto

Estos archivos pueden requerir ajustes:

| Archivo | Que adaptar |
| --- | --- |
| **writing-style-guide.md** | **Convencion de idioma** (seccion "Convencion de Idioma"): el framework usa espanol para contenido e ingles para nombres tecnicos. Adaptar si el proyecto usa otro idioma. **Emojis**: la politica de emojis es configurable. |
| **documentation-structure.md** | **Herramientas**: agregar o quitar herramientas segun el stack del proyecto. |
| **decisions/README.md** | **Indice**: agregar ADRs del proyecto conforme se creen. **Referencias**: actualizar links si cambia la estructura. |
| **troubleshooting/README.md** | **Indices**: actualizar conforme se creen TSBs. |
| **modules/README.md** | **Indice**: agregar modulos conforme se documenten. **Criterios**: ajustar umbrales si el proyecto los necesita diferentes. |

### Crear nuevo

| Archivo | Cuando |
| --- | --- |
| `docs/README.md` | Siempre. Copiar de `_docs-readme-template.md` y personalizar. |
| `docs/architecture.md` | Siempre. Copiar de `_architecture-template.md` y personalizar. |
| Docs Tier 2 | Cuando una feature necesite documentacion de pagina unica: en su carpeta tematica si el tema ya reune 3 o mas; si no, en la raiz (documento independiente o referencia general). Al llegar a 3, moverlos a su carpeta. |
| `docs/env-reference.md` | Siempre: referencia de variables de entorno. |
| `runbooks/`, `compliance/`, `_archive/` | Con su primer documento. Copiar su `README.md` (y la plantilla de runbook). |

---

## Checklist de Bootstrap

Verificar que todo esta en su lugar despues de la adopcion:

### Estructura

- [ ] Carpeta `docs/` creada en la raiz del proyecto
- [ ] `writing-style-guide.md` presente en `docs/`
- [ ] `documentation-structure.md` presente en `docs/`
- [ ] `.markdownlint.jsonc` presente en la **raiz del
      proyecto** (no en `docs/`)
- [ ] `.markdownlint-cli2.jsonc` presente en la **raiz del
      proyecto** (no en `docs/`)
- [ ] `_docs-readme-template.md` presente en `docs/`
- [ ] `_architecture-template.md` presente en `docs/`
- [ ] `_simple-doc-template.md` presente en `docs/`
- [ ] `fundamentacion-documentacion.md` presente en `docs/`

### Decisiones

- [ ] Carpeta `decisions/` con `README.md` y
      `adr-template.md`
- [ ] Primera ADR creada (`0000-use-madr-for-decisions.md`)

### Troubleshooting

- [ ] Carpeta `troubleshooting/` con `README.md` y
      `_template.md` (crear cuando aparezca el primer
      problema, no antes)

### Modulos

- [ ] Carpeta `modules/` con `README.md` y `_template/`
      (crear cuando un modulo cumpla los criterios, no
      antes)

### Personalizacion

- [ ] `docs/README.md` creado a partir de
      `_docs-readme-template.md`
- [ ] `docs/architecture.md` creado a partir de
      `_architecture-template.md`
- [ ] Convencion de idioma revisada en
      `writing-style-guide.md`
- [ ] Extension markdownlint instalada en el editor
- [ ] Equipo informado de las guias de estilo

---

## Referencias

- [README del Framework](README.md) - Vision general
- [Fundamentacion](fundamentacion-documentacion.md) -
  Marco teorico completo
- [Diataxis - Start Here](https://diataxis.fr/start-here/) -
  Filosofia de adopcion incremental
- [arc42 Download](https://arc42.org/download) -
  Modelo de distribucion de templates
- [Good Docs Project](https://www.thegooddocsproject.dev/template) -
  Templates de referencia
