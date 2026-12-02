# [Nombre del Modulo]

> **Estado:** Draft | En revision | Publicado
> **Ultima actualizacion:** YYYY-MM-DD
> **Responsable:** [Nombre o equipo]
> **Template version:** 1.1

Descripcion breve del modulo en 1-2 oraciones. Que problema resuelve y
por que existe.

---

## 📋 Tabla de Contenidos

1. [Vision General](#-vision-general)
2. [Arquitectura](#%EF%B8%8F-arquitectura)
3. [Inicio Rapido](#-inicio-rapido)
4. [Documentacion Detallada](#-documentacion-detallada)
5. [Referencias Relacionadas](#-referencias-relacionadas)

---

## 📖 Vision General

### Proposito

Explicar en 2-3 parrafos:

- Que hace este modulo
- Que problema de negocio resuelve
- Por que es importante en el contexto del sistema

### Alcance

**Incluye:**

- Funcionalidad A
- Funcionalidad B
- Funcionalidad C

**NO incluye:**

- Funcionalidad X (ver modulo Y)
- Funcionalidad Z (fuera de alcance)

### Metricas del Modulo

| Metrica                    | Valor  |
| -------------------------- | ------ |
| Lineas de codigo           | ~X,XXX |
| Tests unitarios            | XXX    |
| Tests E2E                  | XX     |
| Endpoints publicos         | XX     |
| Variables de configuracion | XX     |

---

## 🏗️ Arquitectura

### Diagrama de Contexto

Diagrama de alto nivel mostrando como el modulo interactua con otros
componentes del sistema.

```mermaid
graph TB
    Client[Cliente] --> Module[Este Modulo]
    Module --> DB[(Base de Datos)]
    Module --> Cache[(Redis)]
    Module --> ExtService[Servicio Externo]
```

### Componentes Principales

| Componente | Responsabilidad   | Ubicacion                             |
| ---------- | ----------------- | ------------------------------------- |
| Controller | Endpoints HTTP    | `src/[module]/[module].controller.ts` |
| Service    | Logica de negocio | `src/[module]/[module].service.ts`    |
| Repository | Persistencia      | `src/[module]/infrastructure/`        |

Ver detalles en [architecture/overview.md](./architecture/overview.md).

---

## 🚀 Inicio Rapido

### Prerequisitos

- Dependencia A instalada
- Servicio B corriendo
- Variables de entorno configuradas (ver [reference/configuration.md](./reference/configuration.md))

### Configuracion Minima

```bash
# Variables de entorno requeridas
VARIABLE_1=valor
VARIABLE_2=valor
```

### Verificar Funcionamiento

```bash
# Comando para verificar que el modulo esta funcionando
curl http://localhost:3000/api/[module]/health
```

---

## 📚 Documentacion Detallada

### Arquitectura y Diagramas

| Documento                                                  | Descripcion               |
| ---------------------------------------------------------- | ------------------------- |
| [architecture/overview.md](./architecture/overview.md)     | Vision general y contexto |
| [architecture/components.md](./architecture/components.md) | Building blocks           |
| [architecture/flows/](./architecture/flows/)               | Diagramas de flujo        |

### Conceptos y Explicaciones

| Documento                                        | Descripcion               |
| ------------------------------------------------ | ------------------------- |
| [concepts/concept-a.md](./concepts/concept-a.md) | Explicacion de concepto A |
| [concepts/concept-b.md](./concepts/concept-b.md) | Explicacion de concepto B |

### Guias Practicas

| Guia                                   | Caso de uso        |
| -------------------------------------- | ------------------ |
| [guides/task-a.md](./guides/task-a.md) | Como hacer tarea A |
| [guides/task-b.md](./guides/task-b.md) | Como hacer tarea B |

### Referencia Tecnica

| Documento                                                  | Contenido            |
| ---------------------------------------------------------- | -------------------- |
| [reference/api-endpoints.md](./reference/api-endpoints.md) | Endpoints y DTOs     |
| [reference/configuration.md](./reference/configuration.md) | Variables de entorno |
| [reference/routes-and-api.md](./reference/routes-and-api.md) | Frontend: rutas, API consumida y cache |

---

## 🔗 Referencias Relacionadas

### Documentacion Interna

- [Guia de Estilo](../../writing-style-guide.md)
- [Estructura de Documentacion](../../documentation-structure.md)
- [Decisiones Arquitectonicas](../../decisions/README.md)
- [Troubleshooting](../../troubleshooting/README.md)

### Documentacion Externa

- [Enlace a documentacion externa relevante](https://example.com)

### ADRs Relacionados

| ADR                                    | Titulo      | Estado   |
| -------------------------------------- | ----------- | -------- |
| [XXXX](../../decisions/XXXX-titulo.md) | Descripcion | accepted |

---

## 📝 Historial de Cambios

| Fecha      | Version | Descripcion     |
| ---------- | ------- | --------------- |
| YYYY-MM-DD | 1.0.0   | Version inicial |

---

## 📋 Changelog de Templates

Registro de cambios en los templates de `_template/`.

| Fecha      | Template version | Cambio                            |
| ---------- | ---------------- | --------------------------------- |
| 2026-02-25 | 1.1              | Desacoplar de stack, `_example/`  |
| 2026-02-07 | 1.0              | Version inicial                   |
