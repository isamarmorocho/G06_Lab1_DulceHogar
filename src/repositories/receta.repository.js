const Receta = require("../models/receta");

// REPOSITORIO de recetas (MongoDB): el ÚNICO archivo que usa el modelo de Mongoose.
// Solo guarda y busca; no decide reglas (eso es del servicio) ni conoce req/res (eso es del controlador).
// Si las recetas pasaran a otra base, se reescribe este archivo y el servicio no cambia.

// El formato del id depende de la base: en MongoDB es un ObjectId de 24 caracteres hexadecimales
const isValidId = (id) => typeof id === "string" && /^[a-f0-9]{24}$/i.test(id);

// Ejecuta las validaciones del esquema SIN escribir (lanza ValidationError → 400)
const validate = (data) => new Receta(data).validate();

const create = (data) => Receta.create(data);

// Lista paginada. Devuelve objetos planos con el virtual (duracion) para que el servicio pueda unirles el postre
const findPage = async ({ filter, sort, skip, limit }) => {
  const docs = await Receta.find(filter).sort(sort).skip(skip).limit(limit);
  return docs.map((d) => d.toJSON());
};

// total para la paginación: MISMO filtro que findPage
const count = (filter) => Receta.countDocuments(filter);

// Devuelve el documento de Mongoose (el servicio lo modifica y luego llama a save)
const findById = (id) => Receta.findById(id);

// save() vuelve a correr las validaciones y el pre("validate") del esquema
const save = (doc) => doc.save();

// Devuelve cuántos borró (0 si no existía)
const deleteById = async (id) => (await Receta.deleteOne({ _id: id })).deletedCount;

// ───────── Hito 6 · consultas por postre (usan el índice { postreId: 1, createdAt: -1 }) ─────────

// Recetas de un postre, las más recientes primero
const findByPostre = async (postreId, limit) => {
  const docs = await Receta.find({ postreId }).sort({ createdAt: -1 }).limit(limit);
  return docs.map((d) => d.toJSON());
};

// Resumen con aggregate: conteo y tiempo promedio por dificultad
const statsByPostre = (postreId) =>
  Receta.aggregate([
    { $match: { postreId } },
    { $group: { _id: "$dificultad", total: { $sum: 1 }, tiempoPromedio: { $avg: "$tiempoMin" } } },
    { $sort: { _id: 1 } },
  ]);

// Borrado en cascada "a mano" cuando se borra el postre en PostgreSQL. Devuelve cuántas borró
const deleteByPostreId = async (postreId) => (await Receta.deleteMany({ postreId })).deletedCount;

module.exports = {
  isValidId,
  validate,
  create,
  findPage,
  count,
  findById,
  save,
  deleteById,
  findByPostre,
  statsByPostre,
  deleteByPostreId,
};
