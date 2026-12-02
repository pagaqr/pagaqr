# Arquitectura - [Nombre del Proyecto]

> Vision arquitectonica del sistema completo.
>
> **Estado:** Draft | Publicado
> **Ultima actualizacion:** YYYY-MM-DD
> **Template version:** 1.0

> **Nota:** Este documento describe la arquitectura del
> **proyecto completo**. Para la arquitectura interna de un
> modulo especifico, ver su carpeta
> [modules/](modules/README.md).

---

## Tabla de Contenidos

1. [Contexto del Sistema](#contexto-del-sistema)
2. [Stack Tecnologico](#stack-tecnologico)
3. [Patron Arquitectonico](#patron-arquitectonico)
4. [Estructura de Alto Nivel](#estructura-de-alto-nivel)
5. [Patrones Transversales](#patrones-transversales)
6. [Infraestructura y Deployment](#infraestructura-y-deployment)

---

## Contexto del Sistema

<!-- 1 parrafo + diagrama. Que es el sistema, que problema
     resuelve, quienes son los actores principales. -->

[Descripcion breve del sistema y su proposito.]

### Diagrama de Contexto

<!-- arc42 / C4 nivel 1. Mostrar el sistema como caja negra
     con actores y sistemas externos. -->

```mermaid
graph TB
    subgraph Actores
        User[Usuario]
        Admin[Administrador]
    end

    subgraph Sistema
        App["[Nombre del Proyecto]"]
    end

    subgraph Externos
        ExtAPI[Servicio Externo]
        ExtDB[(Base de Datos Externa)]
    end

    User --> App
    Admin --> App
    App --> ExtAPI
    App --> ExtDB
```

### Actores y Sistemas Externos

| Actor / Sistema | Tipo    | Descripcion                |
| --------------- | ------- | -------------------------- |
| Usuario         | Entrada | Descripcion de interaccion |
| Administrador   | Entrada | Descripcion de interaccion |
| Servicio Externo| Salida  | Descripcion de integracion |

---

## Stack Tecnologico

<!-- Listar tecnologias principales con justificacion breve.
     Si la eleccion tiene ADR, enlazarlo. -->

| Categoria     | Tecnologia      | Justificacion / ADR        |
| ------------- | --------------- | -------------------------- |
| Lenguaje      | [tecnologia]    | Descripcion o link a ADR   |
| Framework     | [tecnologia]    | Descripcion o link a ADR   |
| Base de datos | [tecnologia]    | Descripcion o link a ADR   |
| ORM / ODM     | [tecnologia]    | Descripcion o link a ADR   |
| Cache         | [tecnologia]    | Descripcion o link a ADR   |
| Mensajeria    | [tecnologia]    | Descripcion o link a ADR   |

> **Nota:** Agregar o quitar filas segun aplique al
> proyecto. Enlazar a ADRs cuando la eleccion tecnologica
> tenga uno asociado.

---

## Patron Arquitectonico

<!-- Que estilo arquitectonico sigue el proyecto y por que.
     Enlazar a ADR si la decision esta documentada. -->

**Arquitectura:** [Ej: Hexagonal / Clean / Layered / MVC /
Microservicios]

[1-2 oraciones explicando por que se eligio este patron y
que beneficio aporta al proyecto.]

### Principios y Practicas

<!-- Listar los principios de diseno a los que el proyecto
     se apega. No documentar todos los que existen, solo los
     que el equipo se compromete a seguir activamente. -->

| Principio / Practica | Como se aplica en el proyecto       |
| -------------------- | ----------------------------------- |
| [Ej: SOLID]          | Descripcion de como se aplica       |
| [Ej: DDD]            | Descripcion de como se aplica       |
| [Ej: CQRS]           | Descripcion de como se aplica       |

> **Nota:** Los ejemplos entre corchetes son ilustrativos.
> Listar solo los principios que el equipo adopta
> activamente. Si la eleccion tiene ADR, enlazarlo.

### Diagrama de Capas

<!-- Opcional. Incluir si el patron se expresa mejor
     visualmente. Adaptar las capas al patron real. -->

```mermaid
graph TB
    subgraph Presentacion
        API[Controllers / Handlers]
    end

    subgraph Aplicacion
        Services[Services / Use Cases]
    end

    subgraph Dominio
        Entities[Entidades / Value Objects]
    end

    subgraph Infraestructura
        Repos[Repositorios / Adaptadores]
        External[Servicios Externos]
    end

    API --> Services
    Services --> Entities
    Services --> Repos
    Repos --> External
```

---

## Estructura de Alto Nivel

<!-- arc42 / C4 nivel 2. Como se organizan los modulos o
     servicios entre si. -->

### Diagrama de Contenedores

```mermaid
graph TB
    subgraph Frontend
        Client[Cliente Web / Mobile]
    end

    subgraph Backend
        API[API Gateway / Server]
        ModA[Modulo A]
        ModB[Modulo B]
        ModC[Modulo C]
    end

    subgraph Datos
        DB[(Base de Datos)]
        Cache[(Cache)]
    end

    Client --> API
    API --> ModA
    API --> ModB
    API --> ModC
    ModA --> DB
    ModB --> DB
    ModC --> Cache
```

### Modulos Principales

| Modulo   | Responsabilidad          | Documentacion               |
| -------- | ------------------------ | --------------------------- |
| Modulo A | Descripcion breve        | [Link](modules/modulo-a/)   |
| Modulo B | Descripcion breve        | [Link](modules/modulo-b/)   |
| Modulo C | Descripcion breve        | [Link](modules/modulo-c/)   |

### Estructura de Carpetas del Proyecto

<!-- Estructura de alto nivel del codigo fuente.
     No documentar cada archivo, solo las carpetas
     principales. -->

```text
src/
├── modulo-a/           # Descripcion
├── modulo-b/           # Descripcion
├── modulo-c/           # Descripcion
├── common/             # Codigo compartido
└── config/             # Configuracion
```

---

## Patrones Transversales

<!-- Describir patrones que aplican a todo el proyecto,
     no a un modulo individual. 1-3 oraciones por patron. -->

### Autenticacion y Autorizacion

[Como se maneja auth en el proyecto. Estrategia (JWT,
sessions, OAuth), donde se valida, roles/permisos.]

### Manejo de Errores

[Estrategia global de errores. Formato de respuesta,
codigos HTTP, logging de errores.]

### Validacion

[Como se validan datos de entrada. Donde se aplica,
libreria o patron utilizado.]

### Logging y Observabilidad

[Estrategia de logging. Niveles, formato, herramientas
de monitoreo si aplican.]

---

## Infraestructura y Deployment

### Entornos

| Entorno      | URL / Host       | Proposito                |
| ------------ | ---------------- | ------------------------ |
| Desarrollo   | `localhost:XXXX` | Desarrollo local         |
| Staging      | [URL]            | Pruebas pre-produccion   |
| Produccion   | [URL]            | Ambiente productivo      |

### Diagrama de Deployment

<!-- Opcional. Solo si el deployment no es trivial. -->

```mermaid
graph LR
    subgraph Cloud
        LB[Load Balancer]
        App1[App Instance 1]
        App2[App Instance 2]
        DB[(Database)]
    end

    Client[Cliente] --> LB
    LB --> App1
    LB --> App2
    App1 --> DB
    App2 --> DB
```

### CI/CD

[Descripcion breve del pipeline. Herramienta (GitHub
Actions, GitLab CI, etc.), etapas principales.]

---

## Referencias

- [Decisiones Arquitectonicas](decisions/README.md)
- [Documentacion de Modulos](modules/README.md)
- [Troubleshooting](troubleshooting/README.md)
