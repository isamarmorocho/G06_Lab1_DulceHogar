const Receta = require("../models/receta");

// TALLER · B: todo se calcula DENTRO de MongoDB. aggregate NO convierte tipos: postreId Number y fechas Date

// Un solo viaje a la base para 4 resúmenes ($facet). El $match usa el índice { postreId: 1, createdAt: -1 }
const summaryByPostre = async (postreId, from, to) => {
  const match = { postreId };
  if (from || to) match.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };

  const [facetas] = await Receta.aggregate([
    { $match: match },
    {
      $facet: {
        general: [
          { $group: { _id: null, total: { $sum: 1 }, average: { $avg: "$calificacion" }, lastRecetaAt: { $max: "$createdAt" } } },
        ],
        distribution: [{ $group: { _id: "$calificacion", count: { $sum: 1 } } }],
        byDificultad: [{ $group: { _id: "$dificultad", count: { $sum: 1 } } }, { $sort: { _id: 1 } }],
        topAlergenos: [
          { $unwind: "$alergenos" }, // un documento por cada alérgeno
          { $group: { _id: "$alergenos", count: { $sum: 1 } } },
          { $sort: { count: -1, _id: 1 } },
          { $limit: 3 },
        ],
      },
    },
  ]);
  return facetas;
};

const monthly = (year, postreId) =>
  Receta.aggregate([
    {
      $match: {
        ...(postreId ? { postreId } : {}),
        createdAt: { $gte: new Date(Date.UTC(year, 0, 1)), $lt: new Date(Date.UTC(year + 1, 0, 1)) },
      },
    },
    { $group: { _id: { $month: "$createdAt" }, total: { $sum: 1 }, average: { $avg: "$calificacion" } } },
    { $sort: { _id: 1 } },
  ]);

module.exports = { summaryByPostre, monthly };
