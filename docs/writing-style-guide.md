# Guia de Estilo de Escritura

> Reglas de formato, redaccion y convenciones para escribir
> documentacion Markdown en el proyecto.

## Tabla de Contenidos

1. [Principios Fundamentales](#principios-fundamentales)
2. [Convencion de Idioma](#convencion-de-idioma)
3. [REGLA DE ORO: Referencias vs Codigo](#regla-de-oro-referencias-vs-codigo)
4. [Formato Markdown](#formato-markdown)
5. [Imagenes y Assets](#imagenes-y-assets)
6. [Uso de Emojis](#uso-de-emojis)
7. [Diagramas Mermaid](#diagramas-mermaid)
8. [Accesibilidad](#accesibilidad)

---

## Principios Fundamentales

### Metricas de Calidad

| Metrica                  | Objetivo                      | Razon                           |
| ------------------------ | ----------------------------- | ------------------------------- |
| **Longitud por archivo** | < 500 lineas (max ~800)       | Evitar saturacion               |
| **Longitud por linea**   | < 80 caracteres               | Compatibilidad con herramientas |
| **Bloques de codigo**    | < 20 lineas                   | Preferir referencias            |
| **TOC**                  | Obligatorio si >100 lineas    | Facilitar navegacion            |
| **Diagramas Mermaid**    | 1-3 por archivo, max 12 nodos | Visualizacion clara             |

### Objetivos

1. **Referencias sobre codigo**: Apuntar al codigo fuente en lugar de copiarlo
2. **Concision**: Documentos cortos y enfocados
3. **Navegabilidad**: Tablas y diagramas para escaneo rapido
4. **Mantenibilidad**: Sin duplicacion de codigo

---

## Convencion de Idioma

El proyecto sigue un esquema hibrido para alinearse con
estandares internacionales:

### En Ingles (English)

- Nombres de archivos: `auth-social.md`, `database.md`
- Nombres de variables y funciones: `getUserById`, `isAuthenticated`
- Nombres de clases y tipos: `UserEntity`, `AuthService`
- Nombres de carpetas: `src/`, `docs/`, `infrastructure/`
- Mensajes de commits (opcional, pero recomendado)
- Nombres de branches: `feature/add-login`, `fix/auth-bug`

### En Espanol

- Contenido interno de documentacion (como este archivo)
- Comentarios en codigo fuente
- Mensajes de error orientados al usuario final (si aplica)
- Documentacion de APIs publicas (descripciones en Swagger)

### Ejemplo Practico

```typescript
// Servicio para manejar la autenticacion de usuarios
// Implementa el patron de repositorio para desacoplar la logica
export class AuthService {
  // Busca un usuario por su correo electronico
  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findByEmail(email);
  }
}
```

---

## REGLA DE ORO: Referencias vs Codigo

### Problema Comun

El **error mas frecuente** es copiar codigo completo, resultando en:

- Archivos de 600+ lineas
- Codigo desactualizado (duplicacion = desincronizacion)
- Mantenimiento imposible

### Solucion: Sistema de Referencias

**Regla practica:**

```text
Lineas de codigo > 20 = REFERENCIA
Lineas de codigo <= 20 Y es comando/config = INCLUIR
```

#### CORRECTO - Referencias a archivos

```markdown
### Sistema de Autenticacion

**Dominio:**

- `src/auth/domain/user.ts` - Entidad de dominio
- `src/auth/auth.service.ts` - Logica de negocio

**Infraestructura:**

- `src/auth/infrastructure/persistence/user.repository.ts` - Repositorio

Ver estructura en [auth.md](auth.md)
```

#### CORRECTO - Referencias a carpetas

```markdown
### Servicios de Base de Datos

src/users/infrastructure/persistence/relational/
├── entities/
│ └── user.entity.ts # Entidad del ORM
├── mappers/
│ └── user.mapper.ts # Mapeo dominio <-> persistencia
└── repositories/
└── user.repository.ts # Implementacion del repositorio
```

#### CORRECTO - Referencias a lineas especificas

```markdown
### Configuracion de JWT

Implementacion en:

- Archivo: `src/auth/config/auth.config.ts`
- Lineas: 45-80
- Docs: [auth.md](auth.md#jwt)
```

#### PERMITIDO - Comandos cortos

```bash
npm run migration:generate -- src/database/migrations/AddUserTable
```

#### PERMITIDO - Configuraciones pequenas

```json
{
  "compilerOptions": {
    "strict": true,
    "esModuleInterop": true
  }
}
```

#### NUNCA - Funciones o clases completas

```markdown
# INCORRECTO: Copiar 50+ lineas de funcion

# CORRECTO: Ver `auth.service.ts:63-120`

# INCORRECTO: Copiar clase completa de 200 lineas

# CORRECTO: Implementacion en `user.repository.ts`
```

### Ejemplo Comparativo

#### INCORRECTO (600+ lineas)

```markdown
# Sistema de Autenticacion

## Servicio

class AuthService {
// 200 lineas de codigo copiado aqui
async login() { ... }
async register() { ... }
async forgotPassword() { ... }
}

## Controlador

// Otras 150 lineas de codigo copiado
```

**Problemas:**

- 600+ lineas
- Codigo duplicado del fuente
- Se desactualiza rapidamente

#### CORRECTO (150 lineas)

```markdown
# Sistema de Autenticacion

## Arquitectura

graph TB
AuthController --> AuthService
AuthService --> UserRepository
UserRepository --> PostgreSQL

## Componentes

**Controlador:** `src/auth/auth.controller.ts`

- Endpoints: login, register, forgot-password, refresh

**Servicio:** `src/auth/auth.service.ts`

- Metodos principales: lineas 45-180

**Repositorio:** `src/auth/infrastructure/persistence/`

Ver detalles en [auth.md](auth.md)
```

**Ventajas:**

- 150 lineas (4x mas conciso)
- Referencias al codigo real
- Siempre sincronizado con el fuente

---

## Formato Markdown

### Longitud de Lineas

**Limite recomendado:** 80 caracteres

**Excepciones:**

- URLs y enlaces
- Tablas
- Bloques de codigo

**Razon:** Mejora legibilidad, compatibilidad con terminales,
y facilita diffs en Git.

### Headers

```markdown
# Titulo Principal (H1) - Solo 1 por archivo

## Seccion Principal (H2)

### Subseccion (H3)

#### Detalle (H4) - Usar con moderacion
```

**Reglas:**

- Solo un H1 por archivo (sirve como titulo del documento)
- No saltar niveles (H1 -> H3 es incorrecto)
- Dejar linea vacia antes y despues de headers

### Listas

```markdown
- Elemento 1
  - Sub-elemento
- Elemento 2

1. Paso 1
2. Paso 2

- [x] Completado
- [ ] Pendiente
```

### Tablas

```markdown
| Columna 1 | Columna 2 | Columna 3 |
| --------- | :-------: | --------: |
| Izquierda |  Centro   |   Derecha |
```

### Enlaces

```markdown
[Documento interno](architecture.md)
[Seccion especifica](architecture.md#seccion)
[Sitio externo](https://example.com)
```

### Codigo Inline

```markdown
Usar `nombreVariable` para referencias en el texto.
El comando `git status` muestra el estado actual.
```

### Espaciado

- 1 linea vacia entre parrafos
- 1 linea vacia antes y despues de headers
- 1 linea vacia antes y despues de bloques de codigo
- Maximo 2 lineas vacias consecutivas

---

## Imagenes y Assets

### Formato

| Tipo        | Formato recomendado | Razon                        |
| ----------- | ------------------- | ---------------------------- |
| Diagramas   | SVG                 | Escalable, editable, ligero  |
| Screenshots | PNG                 | Fidelidad visual, compresion |

Evitar fondos transparentes en screenshots para garantizar
legibilidad en cualquier tema (claro/oscuro).

### Naming

Usar `kebab-case` descriptivo:

```text
CORRECTO:
- auth-login-flow.svg
- dashboard-overview-screenshot.png

INCORRECTO:
- diagram1.png
- IMG_20240101.png
- AuthFlow.SVG
```

### Ubicacion

| Nivel      | Ruta                         |
| ---------- | ---------------------------- |
| General    | `docs/img/`                  |
| Por modulo | `docs/modules/[modulo]/img/` |

Las imagenes deben estar co-ubicadas con la documentacion
que las referencia.

### Alt Text

**Obligatorio** en todas las imagenes. Debe ser conciso y
descriptivo (< 155 caracteres):

```markdown
![Diagrama de flujo del proceso de login con MFA](img/auth-login-mfa-flow.svg)
```

---

## Uso de Emojis

### Politica General

El uso de emojis es **opcional pero debe ser consistente**.
Si se decide usarlos, aplicar en todo el proyecto de manera
uniforme.

### Cuando Usar (si se opta por emojis)

- En titulos H2 para facilitar navegacion visual
- En estados: completado, pendiente, error, advertencia

### Cuando NO Usar

- En H3 o niveles inferiores
- En texto corrido
- En nombres de archivos
- Cuando dificulte busquedas (`grep`)

### Emojis Estandar (referencia)

| Emoji | Uso           |
| ----- | ------------- |
| 📋    | Indices, TOC  |
| 🚀    | Quick start   |
| 🏗️    | Arquitectura  |
| 🔧    | Configuracion |
| ✅ ❌ | Estados       |
| ⚠️    | Advertencias  |
| 📊    | Metricas      |
| 🐛    | Debugging     |
| 🔐    | Seguridad     |

### Ejemplo

```markdown
## 🏗️ Arquitectura <-- Emoji en H2 (opcional)

### Patron Hexagonal <-- Sin emoji en H3

Descripcion sin emojis en el texto.
```

---

## Diagramas Mermaid

### Cuando Usar

**Usar para:**

- Arquitectura de sistema
- Flujos de datos
- Secuencias de operaciones
- Relaciones entre componentes

**NO usar para:**

- Datos tabulares (usar tablas markdown)
- Listas simples
- Informacion que cambia frecuentemente

### Limites

- **Maximo 10-12 nodos** por diagrama
- Si necesitas mas, divide en multiples diagramas
- Labels descriptivos y concisos

### Tipos Comunes

**Arquitectura (graph):**

```mermaid
graph TB
    Controller --> Service
    Service --> Repository
    Repository --> Database
```

**Flujo de datos (sequence):**

```mermaid
sequenceDiagram
    Client->>API: POST /auth/login
    API->>Service: validateCredentials()
    Service->>DB: findByEmail()
    DB-->>Service: User
    Service-->>API: JWT Token
    API-->>Client: 200 OK + Token
```

---

## Accesibilidad

### Imagenes

Siempre incluir texto alternativo:

```markdown
![Diagrama de arquitectura hexagonal](img/hexagonal.png)
```

### Diagramas Complejos

Para diagramas Mermaid complejos, agregar descripcion textual:

```markdown
## Arquitectura del Sistema

El sistema sigue el patron hexagonal donde el Controller recibe
peticiones HTTP, las delega al Service que contiene la logica
de negocio, y este utiliza el Repository para persistencia.

[Diagrama Mermaid aqui]
```

### Enlaces

Usar texto descriptivo, no URLs desnudas:

```markdown
# CORRECTO

Ver la [documentacion oficial](https://docs.example.com)

# INCORRECTO

Ver https://docs.example.com
```

---

## Referencias

- [Google Markdown Style Guide](https://google.github.io/styleguide/docguide/style.html)
- [Google Developer Style Guide - Images](https://developers.google.com/style/images)
- [Markdown Guide](https://www.markdownguide.org/)
- [Mermaid Documentation](https://mermaid.js.org/)
- [Estructura de Documentacion](documentation-structure.md) - Organizacion y convenciones
