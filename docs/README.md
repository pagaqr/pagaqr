# Documentación - PagaQR

> Índice central de la documentación técnica de PagaQR.
>
> **Template version:** 1.0

> **Nota:** Este archivo documenta la **carpeta `docs/`**
> (estructura, decisiones, guías). Para instalar, desarrollar o
> probar el proyecto, ver el [README.md de la raíz](../README.md).

---

## Rutas Rápidas

| Necesito...                         | Ir a                                                  |
| ----------------------------------- | ----------------------------------------------------- |
| Dejar una tienda cobrando          | [Inicio rápido](inicio-rapido.md)                     |
| Ver la arquitectura del sistema     | [Arquitectura](architecture.md)                       |
| Consultar una variable de entorno   | [Variables de entorno](env-reference.md)              |
| Entender una decisión de diseño     | [Decisiones](decisions/README.md)                     |
| Saber quién trabaja qué y dónde     | [Carriles de desarrollo](development/carriles.md)     |
| Ver las versiones fijadas           | [Versiones](development/versiones.md)                 |
| Escribir o correr pruebas           | [Pruebas](../test/README.md)                          |
| Escribir documentación correcta     | [Guía de Estilo](writing-style-guide.md)              |
| Conocer las convenciones de `docs/` | [Estructura](documentation-structure.md)              |

---

## Documentación del Proyecto

| Documento                            | Descripción                                   |
| ------------------------------------ | --------------------------------------------- |
| [inicio-rapido.md](inicio-rapido.md) | Una receta por escenario, corrida desde un clon limpio, con el comando que lo comprueba |
| [architecture.md](architecture.md)   | Visión arquitectónica: hexagonal con núcleo funcional, paquetes y fronteras |
| [Modelo de amenazas](security/modelo-de-amenazas.md) | Activos, fronteras, riesgos y controles |
| [Inventario de registros](security/inventario-de-registros.md) | Capas, eventos, acceso, retención y alertas |
| [Revisión de controles](security/revision-de-controles.md) | Evidencia y límites de los controles del corte |
| [Pentest local](security/pentest-local.md) | Prueba de intrusión contra la demo en ejecución: resultados, hallazgos y límites |
| [Gestión de riesgos](security/gestion-de-riesgos.md) | Aceptación, revisión y cadena de suministro |
| [Cuentas y accesos](development/accesos-y-cuentas.md) | Roles, identidad y permisos del proyecto |
| [Cumplimiento](compliance/README.md) | Obligaciones y evidencia de la tienda, el SDK y sus proveedores |
| [env-reference.md](env-reference.md) | Variables de entorno del repositorio y del SDK |
| [residuos-de-auditoria.md](residuos-de-auditoria.md) | Lo que las auditorías de cierre registraron sin bloquear, con su responsable |

---

## Carpetas

| Sección                                       | Contenido                                     |
| --------------------------------------------- | --------------------------------------------- |
| [decisions/](decisions/README.md)             | Decisiones arquitectónicas (ADRs, MADR 3.0)   |
| [development/](development/carriles.md)       | Cómo se trabaja en el repositorio: carriles y versiones |
| [troubleshooting/](troubleshooting/README.md) | Base de conocimiento de problemas (TSBs)      |
| [modules/](modules/README.md)                 | Documentación de módulos complejos            |
| [adapters/](adapters/README.md)               | Estado, evidencia y pendientes de cada adaptador |

---

## Guías del Framework

El framework de documentación se adoptó completo desde su paquete exportable y
se adapta sobre la marcha. Su README original vive en
[\_framework-readme.md](_framework-readme.md) y su guía de adopción en
[bootstrap-guide.md](bootstrap-guide.md).

- [writing-style-guide.md](writing-style-guide.md) - Formato, redacción y
  convenciones de escritura
- [documentation-structure.md](documentation-structure.md) - Organización de
  archivos, naming y herramientas
- [fundamentacion-documentacion.md](fundamentacion-documentacion.md) - Marco
  teórico del framework
