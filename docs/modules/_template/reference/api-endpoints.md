# [Modulo] - API Endpoints

> Referencia de endpoints HTTP del modulo. Para contratos
> detallados (schemas, parametros, responses), ver la
> documentacion interactiva de API (Swagger UI / OpenAPI).
>
> **Template version:** 1.1

---

## 📋 Tabla de Contenidos

1. [Resumen de Endpoints](#-resumen-de-endpoints)
2. [Autenticacion y Roles](#-autenticacion-y-roles)
3. [Flujos entre Endpoints](#-flujos-entre-endpoints)
4. [Errores de Negocio](#%EF%B8%8F-errores-de-negocio)

---

## 📊 Resumen de Endpoints

| Metodo   | Endpoint              | Descripcion        | Auth |
| -------- | --------------------- | ------------------ | ---- |
| `GET`    | `/api/[resource]`     | Listar recursos    | Si   |
| `GET`    | `/api/[resource]/:id` | Obtener recurso    | Si   |
| `POST`   | `/api/[resource]`     | Crear recurso      | Si   |
| `PATCH`  | `/api/[resource]/:id` | Actualizar recurso | Si   |
| `DELETE` | `/api/[resource]/:id` | Eliminar recurso   | Si   |

> **Fuente de verdad:** Los contratos detallados de cada
> endpoint (schemas, parametros, validaciones, responses)
> estan en la documentacion interactiva de API (Swagger UI,
> Redoc, etc.). Este documento cubre la perspectiva de
> negocio y los flujos que esa herramienta no captura.

---

## 🔐 Autenticacion y Roles

Todos los endpoints requieren autenticacion via Bearer
token, excepto donde se indique lo contrario.

```text
Authorization: Bearer <token>
```

### Permisos por Endpoint

| Endpoint                     | Roles Permitidos |
| ---------------------------- | ---------------- |
| `GET /api/[resource]`        | User, Admin      |
| `POST /api/[resource]`       | Admin            |
| `PATCH /api/[resource]/:id`  | Admin            |
| `DELETE /api/[resource]/:id` | Admin            |

---

## 🔄 Flujos entre Endpoints

Documentar secuencias que requieran multiples llamadas.

### Flujo: [Nombre del flujo]

```mermaid
sequenceDiagram
    Client->>API: POST /api/[resource]
    API-->>Client: 201 Created
    Client->>API: GET /api/[resource]/:id
    API-->>Client: 200 OK
```

**Descripcion:** Explicar el contexto de negocio del flujo
y por que los endpoints se invocan en este orden.

---

## ⚠️ Errores de Negocio

Errores especificos del dominio de este modulo. Los errores
genericos HTTP (401, 403, 404, 422, 500) siguen el formato
estandar del proyecto.

| Codigo | Error                      | Causa                          |
| ------ | -------------------------- | ------------------------------ |
| 400    | `[RECURSO]_ALREADY_EXISTS` | Recurso duplicado              |
| 400    | `[RECURSO]_LIMIT_EXCEEDED` | Limite de negocio alcanzado    |
| 409    | `[RECURSO]_STATE_CONFLICT` | Estado no permite la operacion |

---

## 🔗 Referencias

- Documentacion interactiva de API (fuente de verdad)
- [Configuracion](./configuration.md) - Variables de entorno
- [Componentes](../architecture/components.md) - Handlers
  y Services
