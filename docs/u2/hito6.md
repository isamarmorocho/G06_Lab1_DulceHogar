# Hito 6 · API con PostgreSQL y MongoDB juntos

**Grupo:** G06 · Dulce Hogar  **Recurso:** `recetas` (MongoDB)  **Padre:** `postres` (PostgreSQL)

## 1. Qué va a cada base

| Dato | Base | Por qué |
|---|---|---|
| Postres (nombre único, precio, stock), usuarios, clientes, pedidos e ítems, reseñas, categorías, historial | PostgreSQL | Estructura fija y relaciones que deben ser consistentes: un pedido descuenta stock en una transacción, y las FK con `onDelete: Restrict` impiden borrar un postre ya vendido |
| Recetas (ingredientes embebidos, alérgenos, tiempo, dificultad, foto) | MongoDB | Cada receta tiene un número distinto de ingredientes y alérgenos y se lee completa de una vez; un documento la guarda sin 3 tablas extra ni JOIN (hito 1) |

Referencia entre bases: el documento de MongoDB guarda `postreId` (id de `postres` en PostgreSQL) y `autorId` (id de `users`).
El autor sale de `req.user.id` (token JWT), **nunca del body**: si el body trae `autorId`, el servicio lo sobrescribe.

## 2. Endpoints que usan las dos bases

| Endpoint | Lee de PostgreSQL | Lee/escribe en MongoDB | Consultas en total (con 50 documentos) |
|---|---|---|---|
| `POST /api/recetas` (token) | ¿existe el postre? `findUnique` → **404** si no | valida el documento **antes** (400) y después `create` | 2: 1 en PostgreSQL + 1 escritura en MongoDB |
| `GET /api/postres/:id/recetas` | el postre (`findUnique`) → 404 si no existe, y entonces no se consulta MongoDB | `aggregate` (`$match` → `$group` por dificultad: total y tiempo promedio) + `find` de sus recetas (más recientes primero, usa el índice) | 3, tenga 1 o 50 recetas |
| `GET /api/recetas` | los postres de la página con **una** consulta: `where: { id: { in: ids } }` | `find` + `countDocuments` con el mismo filtro | 3 (2 en MongoDB + 1 en PostgreSQL). Con una consulta por receta serían 2 + 50 = 52 (N+1) |
| `DELETE /api/postres/:id` (ADMIN) | borra el postre (o lo rechaza) | `deleteMany({ postreId })` | 2 |

Respuesta de `GET /api/postres/:id/recetas`:

```json
{
  "postre": { "id": 1, "nombre": "Torta de chocolate", "precio": "12.5", "stock": 8, "...": "..." },
  "resumen": {
    "totalRecetas": 2,
    "tiempoPromedio": 60,
    "porDificultad": [{ "dificultad": "facil", "total": 1, "tiempoPromedio": 30 }, { "dificultad": "media", "total": 1, "tiempoPromedio": 90 }]
  },
  "data": [{ "_id": "…", "postreId": 1, "codigo": "REC-101", "nombre": "…", "duracion": "1 h 30 min", "...": "..." }]
}
```

En `GET /api/recetas` cada receta trae `postre: { id, nombre, precio, stock }`, o `null` si el postre ya no existe.

## 3. Borrado entre bases

Al borrar un **postre** de PostgreSQL, sus recetas de MongoDB **se borran después** (cascada a mano en `postre.service.remove`).
Si el postre ya se vendió, PostgreSQL rechaza el borrado (FK `ItemPedido → Postre` con `onDelete: Restrict` → P2003 → **409**) y sus recetas **no se tocan**.

Orden de las operaciones:
1. `postreRepository.deleteById(id)` en PostgreSQL, la base que **puede rechazar**: 0 filas → 404; postre vendido → 409. En los dos casos se corta aquí y MongoDB no se toca.
2. Solo si el paso 1 borró el postre: `recetaRepository.deleteByPostreId(id)` en MongoDB (`deleteMany({ postreId })`, usa el índice).

Si se hiciera al revés (primero MongoDB), un postre vendido perdería sus recetas aunque PostgreSQL después rechace el borrado.

## 4. Sin transacción

No hay transacción entre PostgreSQL y MongoDB: si la segunda escritura falla, la primera **no se deshace**. Por eso se valida todo lo posible antes de escribir y la escritura que no se puede deshacer va al final.

- **`POST /api/recetas`:** primero se valida el documento (`recetaRepository.validate`), después se consulta PostgreSQL y recién entonces se escribe en MongoDB. Si el postre no existe no se escribe nada. Queda un caso raro: el postre se borra justo entre la consulta y el `create`, y la receta queda huérfana. `GET /api/recetas` la muestra con `postre: null`.
- **`DELETE /api/postres/:id`:** si PostgreSQL borra el postre y después falla MongoDB (base caída, red), el cliente recibe 500 pero el postre **ya no existe** y sus recetas quedan **huérfanas**. No se pierde nada importante: son recetas de un postre que ya no se vende.
  - **Cómo se detecta:** las recetas huérfanas salen con `postre: null` en `GET /api/recetas`. Para revisarlo todo, un script compara los `postreId` distintos de MongoDB (`db.recetas.distinct("postreId")`) con los ids de `postres` en PostgreSQL.
  - **Cómo se corrige:** se repite el paso 2. `DELETE` de nuevo responde 404 (el postre ya no está), así que se corre `db.recetas.deleteMany({ postreId: { $in: [ids huérfanos] } })` o el mismo script de revisión. Borrar recetas es idempotente: repetirlo no hace daño.

## 5. Colección de Postman

`postman/G06_LabU2_Parte2.postman_collection.json`: **33 peticiones y 51 aserciones**. Crea sus propios datos (recetas con código al azar, un postre temporal) y los borra al final, así pasa dos veces seguidas.

Requisitos: `docker compose up -d`, `npx prisma migrate dev`, `npx prisma db seed` (crea a Ana, al ADMIN y el pedido ENTREGADO del Brownie que usa la prueba 33) y `npm run dev`.

```bash
npx newman run postman/G06_LabU2_Parte2.postman_collection.json   # o Run collection en Postman, dos veces
```

> ⚠️ **Pendiente del grupo:** captura de las dos corridas en `evidencias/` (por ejemplo, `postman_u2_p2_run1.png` y `run2.png`).
