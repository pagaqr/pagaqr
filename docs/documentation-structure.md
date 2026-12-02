# Estructura de Documentacion

> Convenciones de organizacion, nombres de archivos, estructura
> de carpetas y politicas de mantenimiento de la documentacion.

## Tabla de Contenidos

1. [Convenciones de Nombres](#convenciones-de-nombres)
2. [Estructura de Carpetas](#estructura-de-carpetas)
3. [Deprecacion de Documentos](#deprecacion-de-documentos)
4. [Herramientas Recomendadas](#herramientas-recomendadas)
5. [Checklist Pre-Commit](#checklist-pre-commit)

---

## Convenciones de Nombres

### Archivos Markdown

**Formato:** `kebab-case` (minusculas, separado por guiones)

```text
CORRECTO:
- auth-social.md
- quick-start.md
- webhook-logging-system.md

INCORRECTO:
- AuthSocial.md
- auth_social.md
- AUTH-SOCIAL.md
```

**Longitud:** Idealmente < 30 caracteres

**Excepciones permitidas (mayusculas):**

- `README.md`
- `CHANGELOG.md`
- `CONTRIBUTING.md`

### Por que kebab-case

1. **URL-friendly**: No requiere encoding en URLs
2. **Cross-platform**: Funciona en Linux (case-sensitive) y
   Windows (case-insensitive)
3. **Consistencia web**: Coincide con convenciones de slugs
   en URLs

---

## Estructura de Carpetas

### Jerarquia

```text
docs/
├── README.md                   # Indice principal
├── documento-general.md        # Docs nivel raiz
└── modulo-grande/              # Carpeta para modulos complejos
    ├── README.md               # Indice del modulo
    ├── overview.md
    └── api-reference.md
```

### Criterio para Crear Carpeta

**Crear carpeta cuando:**

- Modulo tiene 3+ archivos relacionados
- Funcionalidad grande y compleja
- Necesidad de agrupar documentacion por tema

**Mantener en raiz cuando:**

- Documento independiente
- Menos de 3 archivos del tema
- Referencia general del proyecto

### Version de Plantilla

`**Template version:**`, en un documento que la declara, es la version de la
plantilla de su repositorio cuya estructura sigue. Cuando una plantilla sube
de version, sus documentos suben con ella al reescribirse contra la nueva, no
antes. Excepcion: los registros inmutables (ADR y TSB) conservan la
version con la que se escribieron, aunque la plantilla cambie despues. Un
repositorio puede quedarse a proposito en una version anterior de una plantilla
(por ejemplo, la de modulo acoplada a su stack): sus documentos declaran esa.

---

## Deprecacion de Documentos

### Politica Progresiva

La deprecacion de documentos sigue un proceso de tres pasos:

#### Paso 1: Banner de deprecacion

Agregar un banner al inicio del documento:

```markdown
> **DEPRECATED:** Este documento ya no se mantiene.
> Ver [Nuevo Documento](./nuevo-doc.md) para informacion
> actualizada.
```

#### Paso 2: Archivar

Mover el documento a `docs/_archive/` cuando ya no sea
relevante para el desarrollo activo. Mantener el banner
de deprecacion.

#### Paso 3: Eliminar

Eliminar el documento despues de un ciclo de release
(o periodo definido por el equipo) si no aporta valor
historico.

### Aplicacion en TSBs

Los documentos de Troubleshooting usan el estado `Archived`
cuando el problema ya no es reproducible o la solucion fue
incorporada permanentemente al codigo.

---

## Herramientas Recomendadas

### VS Code Extensions

- `Markdown All in One` - Auto-TOC, shortcuts, preview
- `markdownlint` - Linting en tiempo real
- `Markdown Preview Mermaid Support` - Preview de diagramas

### Linting

- **markdownlint-cli2** - Linting de Markdown en CLI y CI/CD.
  Reglas en `.markdownlint.jsonc` y runner en
  `.markdownlint-cli2.jsonc`, ambos en la raiz del proyecto
  (no en `docs/`, ver la guia de bootstrap).

### Validacion de Enlaces

- **lychee** - Validador de enlaces escrito en Rust.
  Soporta Markdown, HTML y reStructuredText. Async con
  caching para velocidad.
  [GitHub](https://github.com/lycheeverse/lychee)

### Referencias Externas

- [Google Markdown Style Guide](https://google.github.io/styleguide/docguide/style.html)
- [Markdown Guide](https://www.markdownguide.org/)
- [Mermaid Documentation](https://mermaid.js.org/)

---

## Checklist Pre-Commit

Verificar antes de hacer commit a documentacion:

### Estructura

- [ ] Nombre de archivo en `kebab-case` y minusculas
- [ ] Archivo idealmente < 500 lineas
- [ ] TOC presente si el archivo tiene >100 lineas
- [ ] Un solo H1 por archivo

### Contenido

- [ ] Bloques de codigo < 20 lineas
- [ ] Referencias a archivos en lugar de codigo completo
- [ ] Lineas < 80 caracteres (excepto URLs/tablas/codigo)
- [ ] Contenido en espanol, nombres tecnicos en ingles

### Formato

- [ ] Headers jerarquicos correctos (sin saltar niveles)
- [ ] Enlaces internos funcionan
- [ ] Tablas formateadas correctamente
- [ ] Espaciado consistente

### Calidad

- [ ] Informacion actualizada y precisa
- [ ] Sin contenido duplicado de otros documentos
- [ ] Indices de README actualizados al agregar/eliminar
      documentos

---

## Referencias

- [Guia de Estilo de Escritura](writing-style-guide.md) -
  Reglas de formato y redaccion
- [Google Markdown Style Guide](https://google.github.io/styleguide/docguide/style.html)
- [Grafana - Deprecate or Remove Content](https://grafana.com/docs/writers-toolkit/write/deprecate-remove/)
