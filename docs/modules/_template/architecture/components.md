# [Modulo] - Componentes

> Building blocks del modulo y sus responsabilidades.
>
> **Template version:** 1.1

---

## 📋 Tabla de Contenidos

1. [Diagrama de Componentes](#-diagrama-de-componentes)
2. [Capa de Presentacion](#-capa-de-presentacion)
3. [Capa de Aplicacion](#%EF%B8%8F-capa-de-aplicacion)
4. [Capa de Dominio](#%EF%B8%8F-capa-de-dominio)
5. [Capa de Infraestructura](#-capa-de-infraestructura)

---

## 📊 Diagrama de Componentes

> Adaptar los nombres de componentes al stack del proyecto
> (ej: Controller/Handler/View, Guard/Middleware/Filter,
> DTO/Schema/Serializer).

```mermaid
graph TB
    subgraph Presentacion
        Handler[Handler / Controller]
        Middleware[Middleware / Guards]
    end

    subgraph Aplicacion
        Service[Service / Use Case]
        DTOs[DTOs / Schemas]
    end

    subgraph Dominio
        Entity[Entidades]
        ValueObjects[Value Objects]
    end

    subgraph Infraestructura
        Repository[Repository]
        Mapper[Mapper]
        External[Servicios Externos]
    end

    Handler --> Service
    Middleware --> Service
    Service --> Entity
    Service --> Repository
    Repository --> Mapper
    Mapper --> Entity
```

---

## 🎨 Capa de Presentacion

### Handlers / Controllers

| Archivo             | Responsabilidad |
| ------------------- | --------------- |
| `[archivo-handler]` | Descripcion     |

**Ubicacion:** `src/[module]/`

**Endpoints expuestos:** Ver
[reference/api-endpoints.md](../reference/api-endpoints.md)

### Middleware / Guards

| Componente    | Proposito   |
| ------------- | ----------- |
| `[middleware]` | Descripcion |

**Ubicacion:** `src/[module]/middleware/`

---

## ⚙️ Capa de Aplicacion

### Services / Use Cases

| Archivo            | Responsabilidad   | Dependencias |
| ------------------ | ----------------- | ------------ |
| `[module-service]` | Logica principal  | Repo, Cache  |
| `[otro-service]`   | Logica especifica | Service A    |

**Ubicacion:** `src/[module]/services/`

### DTOs / Schemas

| Categoria | Archivos          | Proposito             |
| --------- | ----------------- | --------------------- |
| Request   | `create-[x].*`    | Entrada de datos      |
| Response  | `[x]-response.*`  | Salida de datos       |
| Internal  | `[x]-internal.*`  | Transferencia interna |

**Ubicacion:** `src/[module]/dto/`

---

## 🏛️ Capa de Dominio

### Entidades

| Entidad      | Descripcion | Ubicacion              |
| ------------ | ----------- | ---------------------- |
| `EntityName` | Descripcion | `src/[module]/domain/` |

### Value Objects

| Value Object | Proposito   |
| ------------ | ----------- |
| `VOName`     | Descripcion |

### Reglas de Negocio

Enumerar las reglas de negocio principales que el
dominio encapsula:

1. Regla 1: Descripcion
2. Regla 2: Descripcion

---

## 🔧 Capa de Infraestructura

### Repositorios

| Repositorio          | Implementacion  | Proposito    |
| -------------------- | --------------- | ------------ |
| `[Entity]Repository` | ORM / Query     | Persistencia |

**Estructura de ejemplo:**

> Adaptar segun el ORM y la estructura del proyecto.

```text
src/[module]/infrastructure/persistence/
├── [entity].repository          # Puerto (abstracto)
└── [implementacion]/
    ├── entities/
    │   └── [entity].entity      # Entidad del ORM
    ├── mappers/
    │   └── [entity].mapper      # Dominio <-> Persistencia
    └── repositories/
        └── [entity].repository  # Implementacion concreta
```

### Mappers

| Mapper         | Conversion                      |
| -------------- | ------------------------------- |
| `EntityMapper` | `DomainEntity` <-> `OrmEntity`  |

### Integraciones Externas

| Servicio        | Proposito   | Ubicacion                |
| --------------- | ----------- | ------------------------ |
| ServicioExterno | Descripcion | `src/[module]/services/` |

---

## 🔀 Diagrama de Dependencias

```mermaid
graph LR
    Handler --> Service
    Service --> Repository
    Service --> ExternalService
    Repository --> Mapper
    Repository --> ORM[ORM / DB Client]
    ExternalService --> HTTPClient
```

---

## 🔗 Referencias

- [Overview](./overview.md) - Contexto del sistema
- [Flujos](./flows/) - Diagramas de procesos
- [API Reference](../reference/api-endpoints.md) - Endpoints
