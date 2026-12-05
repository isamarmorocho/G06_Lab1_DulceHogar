# Hito 5 · Capas con repositorio

**Grupo:** G06 · Dulce Hogar  **Recurso:** `recetas` (MongoDB) y su padre `postres` (PostgreSQL)

Flujo de una petición: **ruta → controlador → servicio → repositorio → modelo**, y de vuelta. Solo el repositorio habla con la base.

## 1. Capas de su recurso

| Capa (2.3.1) | Archivo | Qué hace | Qué NO hace |
|---|---|---|---|
| Presentación | `routes/receta.routes.js` + `controllers/receta.controller.js` (y `GET /postres/:id/recetas` en `routes/postre.routes.js`) | La ruta une verbo + URL + `authenticateToken` con la acción. El controlador lee `req.query`, `req.params`, `req.body` y `req.user`, llama al servicio y responde `200`/`201`/`204`. Los errores los pasa a `next(err)` | No valida reglas, no conoce Mongoose ni Prisma, no arma filtros |
| Negocio | `services/receta.service.js` | Reglas: arma el filtro y el orden desde `?…` (400 si algo es inválido), límites de paginación (`limit ≤ 50`), lista blanca del `PATCH`, 404 si no existe, 403 si no es el autor ni ADMIN, el autor sale del token. En el hito 6: valida el postre en PostgreSQL y une los datos sin N+1 | No hace `require` del modelo ni de Prisma: usa `recetaRepository` y `postreRepository`. No conoce `req`/`res` |
| Persistencia | `repositories/receta.repository.js` (MongoDB) · `repositories/postre.repository.js` (PostgreSQL) | Solo guarda y busca: `find`, `countDocuments`, `findById`, `create`, `save`, `deleteOne`, `deleteMany`, `aggregate` / `prisma.postre.*` | No decide códigos HTTP ni reglas (no sabe qué es un 403) |
| Datos | `models/receta.js` + MongoDB · `prisma/schema.prisma` + PostgreSQL | Forma del documento, validaciones, virtual `duracion`, `pre("validate")` e índice `{ postreId: 1, createdAt: -1 }` | No conoce HTTP ni las reglas de autor |

## 2. Funciones del repositorio

`repositories/receta.repository.js` (único archivo que hace `require("../models/receta")`):

| Función | Llamada a Mongoose | La usa el servicio en… |
|---|---|---|
| `isValidId(id)` | (formato de `ObjectId`: 24 hex) | `getById`, `update`, `remove` → 400 |
| `validate(data)` | `new Receta(data).validate()` | `create` (hito 6: valida antes de consultar PostgreSQL) |
| `create(data)` | `Receta.create` | `create` |
| `findPage({ filter, sort, skip, limit })` | `Receta.find(filter).sort().skip().limit()` | `list` |
| `count(filter)` | `Receta.countDocuments` | `list` (`total`) |
| `findById(id)` | `Receta.findById` | `getById`, `update`, `remove` |
| `save(doc)` | `doc.save()` | `update` (PATCH) |
| `deleteById(id)` | `Receta.deleteOne` | `remove` |
| `findByPostre(postreId, limit)` | `Receta.find({ postreId }).sort({ createdAt: -1 })` | `listByPostre` (hito 6) |
| `statsByPostre(postreId)` | `Receta.aggregate([$match, $group, $sort])` | `listByPostre` (hito 6) |
| `deleteByPostreId(postreId)` | `Receta.deleteMany({ postreId })` | `postre.service.remove` (hito 6) |

`repositories/postre.repository.js` (Prisma): `findAll`, `findById`, `findManyByIds` (`where: { id: { in: ids } }`), `create`, `update`, `deleteById`, `createManyInTransaction`. `postre.service.js` también pasó a usarlo.

Comprobación:

```bash
grep -rn 'require("../models' src/services   # no devuelve nada
grep -rn "mongoose\|prisma" src/controllers  # no devuelve nada
```

## 3. Una ventaja de las capas (2.3.2), con su código

**Mantenimiento: si la colección `recetas` pasara a otra base, por ejemplo a una tabla de PostgreSQL, ¿qué cambia?**

- **Cambian:** `models/receta.js` (pasa a ser un `model Receta` en `schema.prisma`) y `repositories/receta.repository.js`. Por ejemplo, `findPage` pasaría de
  `Receta.find(filter).sort(sort).skip(skip).limit(limit)` a `prisma.receta.findMany({ where, orderBy, skip, take })`, e `isValidId` pasaría de «24 hexadecimales» a «entero positivo».
- **No cambian:** `routes/receta.routes.js`, `controllers/receta.controller.js` y las reglas de `services/receta.service.js` (lista blanca, 403 del autor, límite de 50, 404). El servicio solo llama a `recetaRepository.findPage(...)`, `recetaRepository.isValidId(id)`, etc., y no sabe qué base hay detrás.
- Lo único del servicio que habría que revisar es que el filtro usa la sintaxis de MongoDB (`$gte`, `$regex`). Para aislarlo del todo, el repositorio podría recibir criterios neutros (`{ tiempoDesde, tiempoHasta }`) y traducirlos él mismo.

**Pruebas (de regalo):** `test/receta.test.js` prueba el servicio y el controlador **sin levantar MongoDB ni PostgreSQL**: reemplaza las funciones del repositorio con `mock.method(recetaRepository, "findPage", …)`. Así se comprueba, por ejemplo, que `?sort=precio` responde 400 **sin** llegar a la base (`findPage` nunca se llama). Correr con `npm test`.
