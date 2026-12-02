# Documentacion - [Nombre del Proyecto]

> Indice central de la documentacion tecnica del proyecto.
>
> **Template version:** 1.0

> **Nota:** Este archivo documenta la **carpeta `docs/`**
> (estructura, decisiones, guias). Para informacion sobre
> como instalar, ejecutar o desplegar el proyecto, ver el
> [README.md de la raiz del proyecto](../README.md).

---

## Rutas Rapidas

| Necesito...                     | Ir a                                          |
| ------------------------------- | --------------------------------------------- |
| Ver la arquitectura del sistema | [Arquitectura](architecture.md)               |
| Consultar una variable de entorno | [Variables de entorno](env-reference.md)    |
| Entender una decision de diseno | [Decisiones](decisions/README.md)             |
| Resolver un problema conocido   | [Troubleshooting](troubleshooting/README.md)  |
| Documentar un modulo complejo   | [Modulos](modules/README.md)                  |
| Escribir documentacion correcta | [Guia de Estilo](writing-style-guide.md)      |
| Conocer las convenciones        | [Estructura](documentation-structure.md)      |

---

## Documentacion del Proyecto

> Referencias generales del proyecto y paginas Tier 2 cuyo tema
> aun no reune 3, en la raiz de `docs/`. Al llegar a 3, pasan a
> su carpeta tematica (ver Carpetas). Usar
> [\_simple-doc-template.md](_simple-doc-template.md)
> como base.

| Documento                          | Descripcion                      |
| ---------------------------------- | -------------------------------- |
| [architecture.md](architecture.md) | Vision arquitectonica del sistema|
| [env-reference.md](env-reference.md) | Variables de entorno           |

---

## Carpetas

> Cada carpeta responde a una pregunta y tiene su propio
> indice. Agregar las tematicas (`development/`,
> `platform/`...), `runbooks/`, `compliance/` y `_archive/`
> conforme se creen.

| Seccion                                        | Contenido                                  |
| ---------------------------------------------- | ------------------------------------------ |
| [decisions/](decisions/README.md)              | Decisiones arquitectonicas (ADRs, MADR 3.0)|
| [troubleshooting/](troubleshooting/README.md)  | Base de conocimiento de problemas (TSBs)   |
| [modules/](modules/README.md)                  | Documentacion de modulos complejos         |

---

## Guias del Framework

- [writing-style-guide.md](writing-style-guide.md) -
  Formato, redaccion y convenciones de escritura
- [documentation-structure.md](documentation-structure.md) -
  Organizacion de archivos, naming, herramientas
- [fundamentacion-documentacion.md](fundamentacion-documentacion.md) -
  Marco teorico del framework de documentacion
