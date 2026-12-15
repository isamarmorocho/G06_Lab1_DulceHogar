const HttpError = require("../utils/httpError");
const recetaRepository = require("../repositories/receta.repository");
const postreRepository = require("../repositories/postre.repository");

// SERVICIO de recetas: aquí están las REGLAS (400, 403, 404, lista blanca, límites de paginación, orden permitido).
// No importa el modelo ni Prisma: MongoDB por recetaRepository y PostgreSQL por postreRepository.
// Hito 6: NO hay transacción entre las dos bases → se lee y valida primero y se escribe al final.

const DIFICULTADES = ["facil", "media", "dificil"];
const CAMPOS_ORDEN = ["createdAt", "nombre", "tiempoMin", "codigo"]; // solo se ordena por estos campos
const CAMPOS_EDITABLES = ["nombre", "dificultad", "tiempoMin", "ingredientes", "alergenos", "fotoUrl", "calificacion"]; // lista blanca del PATCH
const LIMIT_DEFAULT = 10;
const LIMIT_MAX = 50;

// ───────────── Lectura de los parámetros de la lista (?…) ─────────────

// ?a=1&a=2 llega como arreglo: solo se acepta un valor por parámetro
const unValor = (query, nombre) => {
  const v = query[nombre];
  if (v === undefined) return undefined;
  if (typeof v !== "string" || v.trim() === "") throw new HttpError(400, `${nombre} debe tener un único valor`);
  return v.trim();
};

const entero = (query, nombre, { min = 0, max } = {}) => {
  const v = unValor(query, nombre);
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || (max !== undefined && n > max)) {
    throw new HttpError(400, `${nombre} debe ser un entero${max !== undefined ? ` entre ${min} y ${max}` : ` mayor o igual a ${min}`}`);
  }
  return n;
};

// Un texto del usuario no puede usarse directo como expresión regular: se escapan . * + ? ( ) [ ] …
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Arma { filter, sort, page, limit } a partir de req.query. Cualquier parámetro inválido → 400
const buildQuery = (query = {}) => {
  const filter = {};

  // 1. Igualdad: ?postreId=1 · ?dificultad=facil
  const postreId = entero(query, "postreId", { min: 1 });
  if (postreId !== undefined) filter.postreId = postreId;

  const dificultad = unValor(query, "dificultad");
  if (dificultad !== undefined) {
    if (!DIFICULTADES.includes(dificultad)) throw new HttpError(400, `dificultad debe ser una de: ${DIFICULTADES.join(", ")}`);
    filter.dificultad = dificultad;
  }

  // 2. Rango: ?tiempoDesde=30&tiempoHasta=90 → { tiempoMin: { $gte: 30, $lte: 90 } }
  const desde = entero(query, "tiempoDesde", { min: 0 });
  const hasta = entero(query, "tiempoHasta", { min: 0 });
  if (desde !== undefined && hasta !== undefined && desde > hasta) throw new HttpError(400, "tiempoDesde no puede ser mayor que tiempoHasta");
  if (desde !== undefined || hasta !== undefined) {
    filter.tiempoMin = {};
    if (desde !== undefined) filter.tiempoMin.$gte = desde;
    if (hasta !== undefined) filter.tiempoMin.$lte = hasta;
  }

  // 3. Texto: ?nombre=choco → { nombre: { $regex: "choco", $options: "i" } } (sin distinguir mayúsculas)
  const nombre = unValor(query, "nombre");
  if (nombre !== undefined) {
    if (nombre.length > 80) throw new HttpError(400, "nombre no puede superar los 80 caracteres");
    filter.nombre = { $regex: escapeRegex(nombre), $options: "i" };
  }

  // 4. Extra del workload: ?sinAlergeno=gluten → recetas que NO tienen ese alérgeno
  const sinAlergeno = unValor(query, "sinAlergeno");
  if (sinAlergeno !== undefined) filter.alergenos = { $ne: sinAlergeno.toLowerCase() };

  // 5. Orden: ?sort=-tiempoMin (el - es descendente). Solo campos permitidos. Por defecto, las más recientes primero
  const sortParam = unValor(query, "sort") ?? "-createdAt";
  const campo = sortParam.replace(/^-/, "");
  if (!CAMPOS_ORDEN.includes(campo)) throw new HttpError(400, `sort solo acepta: ${CAMPOS_ORDEN.join(", ")} (con - para descendente)`);
  const dir = sortParam.startsWith("-") ? -1 : 1;
  const sort = { [campo]: dir, _id: dir }; // _id desempata: la paginación no repite ni salta documentos

  // 6. Paginación: page >= 1 y 1 <= limit <= 50
  const page = entero(query, "page", { min: 1 }) ?? 1;
  const limit = entero(query, "limit", { min: 1, max: LIMIT_MAX }) ?? LIMIT_DEFAULT;

  return { filter, sort, page, limit };
};

// ───────────── Reglas de cada operación ─────────────

const checkId = (id) => {
  if (!recetaRepository.isValidId(id)) throw new HttpError(400, "El id de la receta no tiene un formato válido");
};

// Solo el autor o un ADMIN pueden modificar/borrar
const checkAutor = (receta, user) => {
  if (receta.autorId !== user.id && user.role !== "ADMIN") throw new HttpError(403, "Solo el autor de la receta o un ADMIN puede modificarla");
};

// Une a cada receta su postre de PostgreSQL con UNA consulta (WHERE id IN (…)), no una por receta (N+1)
const conPostre = async (recetas) => {
  const ids = [...new Set(recetas.map((r) => r.postreId))];
  const postres = ids.length ? await postreRepository.findManyByIds(ids) : [];
  const porId = new Map(postres.map((p) => [p.id, p]));
  return recetas.map((r) => ({ ...r, postre: porId.get(r.postreId) ?? null })); // null: el postre ya no existe
};

// GET /api/recetas → { data, total, page, limit, pages }
// Consultas: 2 en MongoDB (find + countDocuments) + 1 en PostgreSQL (IN) = 3, sean 10 o 50 recetas
const list = async (query) => {
  const { filter, sort, page, limit } = buildQuery(query);
  const [recetas, total] = await Promise.all([
    recetaRepository.findPage({ filter, sort, skip: (page - 1) * limit, limit }),
    recetaRepository.count(filter), // mismo filtro que la lista
  ]);
  return { data: await conPostre(recetas), total, page, limit, pages: Math.ceil(total / limit) };
};

// GET /api/recetas/:id → 400 · 404
const getById = async (id) => {
  checkId(id);
  const receta = await recetaRepository.findById(id);
  if (!receta) throw new HttpError(404, "Receta no encontrada");
  return receta;
};

// POST /api/recetas → el autor sale del token (user.id), nunca del body
// Orden: 1) validar el documento (400) · 2) ¿existe el postre en PostgreSQL? (404) · 3) recién entonces escribir en MongoDB
const create = async (user, body) => {
  const data = { ...(body ?? {}), autorId: user.id }; // si el body trae autorId, se sobrescribe con el del token
  delete data.replies; // TALLER: respuestas y «útil» solo se cambian por sus endpoints
  delete data.helpfulBy;
  await recetaRepository.validate(data); // ValidationError → 400 (sin escribir nada)
  const postre = await postreRepository.findById(data.postreId);
  if (!postre) throw new HttpError(404, `El postre ${data.postreId} no existe`);
  return recetaRepository.create(data); // código repetido (11000) → 409
};

// PATCH /api/recetas/:id → findById + save, solo con los campos de la lista blanca
const update = async (user, id, body) => {
  checkId(id);
  const cambios = Object.fromEntries(CAMPOS_EDITABLES.filter((k) => body?.[k] !== undefined).map((k) => [k, body[k]]));
  if (Object.keys(cambios).length === 0) {
    throw new HttpError(400, `Envía al menos un campo editable: ${CAMPOS_EDITABLES.join(", ")}`);
  }
  const receta = await getById(id); // 404
  checkAutor(receta, user); // 403
  receta.set(cambios); // codigo, postreId y autorId NO se pueden cambiar: no están en la lista blanca
  return recetaRepository.save(receta); // valida de nuevo el documento completo → 400
};

// DELETE /api/recetas/:id → 204 · 400 · 403 · 404
const remove = async (user, id) => {
  const receta = await getById(id);
  checkAutor(receta, user);
  await recetaRepository.deleteById(id);
};

// GET /api/postres/:id/recetas → el postre (PostgreSQL) + resumen con aggregate + sus recetas (MongoDB)
// Consultas: 1 en PostgreSQL + 2 en MongoDB (aggregate y find) = 3, sin importar cuántas recetas tenga
const listByPostre = async (postreIdParam, query = {}) => {
  const postreId = Number(postreIdParam);
  if (!Number.isInteger(postreId) || postreId < 1) throw new HttpError(400, "El id del postre debe ser un entero positivo");
  const limit = entero(query, "limit", { min: 1, max: LIMIT_MAX }) ?? LIMIT_DEFAULT;

  const postre = await postreRepository.findById(postreId); // primero PostgreSQL: si no existe, ni se consulta MongoDB
  if (!postre) throw new HttpError(404, "Postre no encontrado");

  const [grupos, data] = await Promise.all([
    recetaRepository.statsByPostre(postreId),
    recetaRepository.findByPostre(postreId, limit),
  ]);

  const totalRecetas = grupos.reduce((s, g) => s + g.total, 0);
  const sumaTiempos = grupos.reduce((s, g) => s + g.tiempoPromedio * g.total, 0);
  const redondear = (n) => Math.round(n * 10) / 10;
  const resumen = {
    totalRecetas,
    tiempoPromedio: totalRecetas ? redondear(sumaTiempos / totalRecetas) : null,
    porDificultad: grupos.map((g) => ({ dificultad: g._id, total: g.total, tiempoPromedio: redondear(g.tiempoPromedio) })),
  };
  return { postre, resumen, data };
};

module.exports = { list, getById, create, update, remove, listByPostre, buildQuery, CAMPOS_EDITABLES, CAMPOS_ORDEN, LIMIT_MAX };
