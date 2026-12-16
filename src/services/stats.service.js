const HttpError = require("../utils/httpError");
const statsRepository = require("../repositories/stats.repository");
const postreRepository = require("../repositories/postre.repository");

// TALLER · B: validación de parámetros y forma de la respuesta
const redondear = (n) => (n == null ? null : Math.round(n * 10) / 10);

const enteroPositivo = (valor, nombre) => {
  const n = Number(valor);
  if (typeof valor !== "string" || !Number.isInteger(n) || n < 1) throw new HttpError(400, `${nombre} debe ser un entero positivo`);
  return n;
};

// Acepta AAAA-MM-DD. Con finDelDia, "to" incluye todo ese día
const fecha = (valor, nombre, finDelDia = false) => {
  if (valor === undefined) return undefined;
  const invalida = new HttpError(400, `${nombre} debe ser una fecha válida AAAA-MM-DD`);
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) throw invalida;
  const d = new Date(`${valor}T00:00:00.000Z`);
  // 2026-02-30 se convertiría sola en marzo: se rechaza
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== valor) throw invalida;
  if (finDelDia) d.setUTCHours(23, 59, 59, 999);
  return d;
};

const summary = async (idParam, query) => {
  const postreId = enteroPositivo(idParam, "El id del postre");
  const from = fecha(query.from, "from");
  const to = fecha(query.to, "to", true);
  if (from && to && from > to) throw new HttpError(400, "from no puede ser posterior a to");

  const postre = await postreRepository.findById(postreId);
  if (!postre) throw new HttpError(404, "Postre no encontrado");

  const f = await statsRepository.summaryByPostre(postreId, from, to);
  const general = f.general[0];
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }; // las 5 estrellas aparecen aunque tengan 0
  for (const g of f.distribution) if (g._id in distribution) distribution[g._id] = g.count;

  return {
    postre,
    total: general?.total ?? 0,
    average: redondear(general?.average),
    lastRecetaAt: general?.lastRecetaAt ?? null,
    distribution,
    byDificultad: f.byDificultad.map((g) => ({ dificultad: g._id, count: g.count })),
    topAlergenos: f.topAlergenos.map((g) => ({ alergeno: g._id, count: g.count })),
  };
};

const monthly = async (query) => {
  let year = new Date().getUTCFullYear();
  if (query.year !== undefined) {
    year = Number(query.year);
    if (typeof query.year !== "string" || !Number.isInteger(year) || year < 2000 || year > 2100) {
      throw new HttpError(400, "year debe ser un entero entre 2000 y 2100");
    }
  }
  const postreId = query.postreId === undefined ? undefined : enteroPositivo(query.postreId, "postreId");
  const grupos = await statsRepository.monthly(year, postreId);
  return { year, months: grupos.map((g) => ({ month: g._id, total: g.total, average: redondear(g.average) })) };
};

module.exports = { summary, monthly };
