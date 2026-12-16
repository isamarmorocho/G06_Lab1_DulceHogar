const HttpError = require("../utils/httpError");
const rankingRepository = require("../repositories/ranking.repository");
const postreRepository = require("../repositories/postre.repository");

// TALLER · C: une las dos bases con DOS consultas en total, sin N+1
const entero = (valor, nombre, porDefecto, max) => {
  if (valor === undefined) return porDefecto;
  const n = Number(valor);
  if (typeof valor !== "string" || !Number.isInteger(n) || n < 1 || (max && n > max)) {
    throw new HttpError(400, `${nombre} debe ser un entero positivo${max ? ` (máximo ${max})` : ""}`);
  }
  return n;
};

const ranking = async (query) => {
  const minRecetas = entero(query.minRecetas, "minRecetas", 1);
  const limit = entero(query.limit, "limit", 5, 50);
  if (query.categoria !== undefined && typeof query.categoria !== "string") throw new HttpError(400, "categoria debe tener un único valor");
  const categoria = query.categoria?.trim() || null;

  const grupos = await rankingRepository.averageByPostre(minRecetas); // 1. MongoDB
  const ids = grupos.map((g) => g._id);
  const postres = ids.length ? await postreRepository.findForRanking(ids, categoria) : []; // 2. PostgreSQL
  const porId = new Map(postres.map((p) => [p.id, p]));

  // 3. Se respeta el orden de MongoDB, se saltan los que no vinieron y el límite se aplica DESPUÉS de filtrar
  const data = grupos
    .filter((g) => {
      if (porId.has(g._id)) return true;
      if (!categoria) console.warn(`Recetas huérfanas: el postre ${g._id} no existe en PostgreSQL`); // reto opcional
      return false;
    })
    .slice(0, limit)
    .map((g, i) => ({ position: i + 1, postre: porId.get(g._id), average: Math.round(g.average * 10) / 10, total: g.total }));

  return { minRecetas, categoria, data };
};

const misRecetas = async (userId, query) => {
  const page = entero(query.page, "page", 1);
  const limit = entero(query.limit, "limit", 10, 50);
  const [recetas, total] = await Promise.all([
    rankingRepository.findByAutor(userId, (page - 1) * limit, limit),
    rankingRepository.countByAutor(userId),
  ]);
  const ids = [...new Set(recetas.map((r) => r.postreId))];
  const postres = ids.length ? await postreRepository.findManyByIds(ids) : [];
  const porId = new Map(postres.map((p) => [p.id, p]));
  const data = recetas.map((r) => ({ ...r, postre: porId.get(r.postreId) ?? null }));
  return { data, total, page, limit, pages: Math.ceil(total / limit) };
};

module.exports = { ranking, misRecetas };
