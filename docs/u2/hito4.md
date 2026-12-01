# Hito 4 · CRUD, filtros, orden, paginación e índices

**Grupo:** G06  **Emprendimiento:** Dulce Hogar (repostería casera)  **Colección (hito 3):** `recetas` (MongoDB)

## 1. Endpoints

| Verbo | Ruta | Protegida | Respuestas |
|---|---|---|---|
| GET | `/api/recetas` | No | 200 · 400 |
| GET | `/api/recetas/:id` | No | 200 · 400 · 404 |
| POST | `/api/recetas` | Sí (token; el autor sale de `req.user.id`) | 201 · 400 · 401 · 404 · 409 |
| PATCH | `/api/recetas/:id` | Sí (autor de la receta o ADMIN) | 200 · 400 · 401 · 403 · 404 |
| DELETE | `/api/recetas/:id` | Sí (autor de la receta o ADMIN) | 204 · 400 · 401 · 403 · 404 |

- `:id` mal formado (no son 24 caracteres hexadecimales) → **400**; bien formado pero no existe → **404**.
- `409` en `POST`: `codigo` repetido (índice único del hito 3). El `404` del `POST` es del hito 6 (el postre no existe en PostgreSQL).

## 2. Parámetros de la lista

Respuesta: `{ data, total, page, limit, pages }`. `total` sale de `countDocuments(filtro)` con el **mismo filtro** de `find`.

| Parámetro | Ejemplo | Filtro de MongoDB que arma el servicio |
|---|---|---|
| igualdad | `?postreId=1` · `?dificultad=facil` | `{ postreId: 1 }` · `{ dificultad: "facil" }` (solo `facil`, `media`, `dificil`; otro valor → 400) |
| rango | `?tiempoDesde=30&tiempoHasta=90` | `{ tiempoMin: { $gte: 30, $lte: 90 } }` (enteros ≥ 0; `tiempoDesde > tiempoHasta` → 400) |
| texto | `?nombre=choco` | `{ nombre: { $regex: "choco", $options: "i" } }` (el texto se escapa antes de usarlo como regex) |
| extra | `?sinAlergeno=gluten` | `{ alergenos: { $ne: "gluten" } }` (recetas aptas para quien no puede comer gluten) |
| `sort` | `?sort=-tiempoMin` | campos permitidos: `createdAt`, `nombre`, `tiempoMin`, `codigo` (con `-` descendente). Otro campo → 400. Por defecto `-createdAt` |
| `page`, `limit` | `?page=2&limit=10` | `skip((page-1)*limit).limit(limit)`; `page ≥ 1`, `1 ≤ limit ≤ 50` (por defecto 10). Fuera de eso → 400 |

Además del campo pedido, el orden lleva `_id` como desempate para que dos recetas con el mismo valor no se repitan entre páginas.

Campos que se pueden cambiar con `PATCH` (lista blanca): `nombre`, `dificultad`, `tiempoMin`, `ingredientes`, `alergenos`, `fotoUrl`.
No se cambian: `codigo` (identifica la receta), `postreId` (habría que volver a validarlo en PostgreSQL) y `autorId` (sale del token). Si el body solo trae campos fuera de la lista → 400.

`PATCH` usa `findById` + `set` + `save()`, así se vuelven a ejecutar las validaciones y el `pre("validate")` del esquema (por ejemplo, normalizar los alérgenos).

## 3. Índice

Consulta más frecuente del workload (hito 2): **el cliente ve la receta y los alérgenos de un postre antes de pedirlo (~50 por día)**, es decir, «las recetas de un postre, las más recientes primero».

```js
// src/models/receta.js
recetaSchema.index({ postreId: 1, createdAt: -1 });
```

Primero va el campo de igualdad (`postreId`) y después el de orden (`createdAt`): MongoDB encuentra las recetas del postre en el índice y ya salen ordenadas, sin ordenar en memoria (sin etapa `SORT`).
El mismo índice lo usan `GET /api/recetas?postreId=…`, `GET /api/postres/:id/recetas` y el borrado en cascada del hito 6 (`deleteMany({ postreId })`).

Mongoose crea el índice al arrancar la API (`autoIndex`). Para comprobarlo: `db.recetas.getIndexes()` debe mostrar `postreId_1_createdAt_-1`.

## 4. explain

Script listo en [`explain.mongodb.js`](explain.mongodb.js) (playground de VS Code o `mongosh`). Inserta 50 recetas de prueba, ejecuta el `explain` y las borra.

```
db.recetas.find({ postreId: 1 }).sort({ createdAt: -1 }).explain("executionStats")
```

> ⚠️ **Pendiente del grupo:** pegar aquí la salida real (o la captura de Compass → Explain Plan en `evidencias/explain_hito4.png`). No se inventa: hay que correrlo con la API levantada al menos una vez, para que exista el índice.

```
(pegar aquí queryPlanner.winningPlan y executionStats)
```

- Etapa ganadora: `FETCH` → `IXSCAN` (índice `postreId_1_createdAt_-1`), sin `SORT` en memoria
- `totalKeysExamined`: ____  ·  `totalDocsExamined`: ____  ·  `nReturned`: ____

Lo que hay que ver: `totalDocsExamined` igual a `nReturned`, porque solo se leen las recetas del postre y no toda la colección. Si sale `COLLSCAN`, el índice no existe todavía.
