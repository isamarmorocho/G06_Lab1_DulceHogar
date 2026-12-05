const recetaService = require("../services/receta.service");

// CONTROLADOR de recetas: solo HTTP. Lee req.query, req.params, req.body y req.user,
// llama al servicio y responde con el código. No conoce Mongoose ni Prisma; los errores van a errorHandler.

// GET /api/recetas?postreId=&dificultad=&tiempoDesde=&tiempoHasta=&nombre=&sort=&page=&limit= → 200 · 400
const list = async (req, res, next) => {
  try {
    res.json(await recetaService.list(req.query));
  } catch (err) {
    next(err);
  }
};

// GET /api/recetas/:id → 200 · 400 · 404
const getById = async (req, res, next) => {
  try {
    res.json(await recetaService.getById(req.params.id));
  } catch (err) {
    next(err);
  }
};

// POST /api/recetas (token) → 201 · 400 · 401 · 404 (postre no existe en PostgreSQL) · 409
const create = async (req, res, next) => {
  try {
    res.status(201).json(await recetaService.create(req.user, req.body));
  } catch (err) {
    next(err);
  }
};

// PATCH /api/recetas/:id (token) → 200 · 400 · 403 · 404
const update = async (req, res, next) => {
  try {
    res.json(await recetaService.update(req.user, req.params.id, req.body));
  } catch (err) {
    next(err);
  }
};

// DELETE /api/recetas/:id (token) → 204 · 400 · 403 · 404
const remove = async (req, res, next) => {
  try {
    await recetaService.remove(req.user, req.params.id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
};

// GET /api/postres/:id/recetas → 200 { postre, resumen, data } · 400 · 404
const listByPostre = async (req, res, next) => {
  try {
    res.json(await recetaService.listByPostre(req.params.id, req.query));
  } catch (err) {
    next(err);
  }
};

module.exports = { list, getById, create, update, remove, listByPostre };
