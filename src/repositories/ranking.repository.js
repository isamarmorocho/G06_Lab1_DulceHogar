const Receta = require("../models/receta");

// TALLER · C: promedio por postre. _id desempata para que el orden sea siempre el mismo
const averageByPostre = (minRecetas) =>
  Receta.aggregate([
    { $group: { _id: "$postreId", average: { $avg: "$calificacion" }, total: { $sum: 1 } } },
    { $match: { total: { $gte: minRecetas } } },
    { $sort: { average: -1, total: -1, _id: 1 } },
  ]);

// lean() devuelve objetos planos; sin respuestas ni útiles
const findByAutor = (autorId, skip, limit) =>
  Receta.find({ autorId }).select("-replies -helpfulBy").sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean();

const countByAutor = (autorId) => Receta.countDocuments({ autorId });

module.exports = { averageByPostre, findByAutor, countByAutor };
