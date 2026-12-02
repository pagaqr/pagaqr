# [Modulo] - Rutas y API consumida

> Referencia de un modulo de **frontend**: las rutas que ofrece, los
> endpoints del backend que consume y las claves de cache de sus consultas.
> El contrato de cada endpoint (schemas, validaciones, respuestas) vive en
> la documentacion del backend: aqui se enlaza, no se copia.
>
> **Template version:** 1.1

---

## 📋 Tabla de Contenidos

1. [Rutas](#%EF%B8%8F-rutas)
2. [API Consumida](#-api-consumida)
3. [Claves de Cache](#%EF%B8%8F-claves-de-cache)

---

## 🗺️ Rutas

| Ruta                     | Pagina                                  | Acceso          |
| ------------------------ | --------------------------------------- | --------------- |
| `/[lang]/[ruta]`         | `src/app/[language]/[ruta]/page.tsx`    | Publica         |
| `/[lang]/[ruta]/[id]`    | `src/app/[language]/[ruta]/[id]/page.tsx` | Autenticado   |

> **Acceso:** el guard o HOC que protege la pagina y los roles que admite.
> Cada patron de ruta se lista una vez: el prefijo de idioma y los IDs no
> multiplican.

---

## 🔌 API Consumida

| Metodo | Endpoint del backend | Servicio del cliente         | Lo usa                  |
| ------ | -------------------- | ---------------------------- | ----------------------- |
| `GET`  | `/v1/[resource]`     | `use[Recurso]Service`        | `[Pagina o componente]` |
| `POST` | `/v1/[resource]`     | `useCreate[Recurso]Service`  | `[Pagina o componente]` |

> **Fuente de verdad del contrato:** la referencia de API del modulo
> equivalente en el backend. Si el cliente transforma la respuesta (mapper),
> nombrar el mapper.

---

## 🗝️ Claves de Cache

| Clave de consulta         | Parametros    | La invalidan            |
| ------------------------- | ------------- | ----------------------- |
| `[recurso].list(filtros)` | Filtros       | Crear, editar, eliminar |
| `[recurso].detail(id)`    | ID            | Editar, eliminar        |

> Solo si el modulo tiene consultas propias. Una clave incluye todo lo que
> cambia la respuesta.
