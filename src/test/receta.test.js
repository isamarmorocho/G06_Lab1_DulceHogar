// Pruebas de recetas SIN levantar MongoDB ni PostgreSQL: se simulan los repositorios (hito 5).
// Correr: npm test
require("./stubs");
const { test, describe, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

const app = require("../src/app");
const Receta = require("../src/models/receta");
const recetaRepository = require("../src/repositories/receta.repository");
const recetaService = require("../src/services/receta.service");

const ID = "64b0000000000000000000aa";
const ana = { id: 2, role: "USER" };
const otro = { id: 3, role: "USER" };
const admin = { id: 1, role: "ADMIN" };
const token = (u) => `Bearer ${jwt.sign(u, process.env.JWT_SECRET)}`;

const recetaValida = (extra = {}) => ({
  postreId: 1,
  codigo: "REC-010",
  nombre: "Torta de chocolate húmeda",
  dificultad: "media",
  tiempoMin: 90,
  ingredientes: [{ nombre: "harina", cantidad: 300, unidad: "g" }],
  alergenos: ["Gluten"],
  ...extra,
});

// Documento real de Mongoose (sin conexión): valida igual que en la base
const doc = (extra = {}) => new Receta({ _id: ID, autorId: ana.id, ...recetaValida(), ...extra });

// ── Servidor HTTP de prueba ──
let server;
let base;
const http = async (method, path, { body, auth } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", ...(auth ? { Authorization: auth } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
};

beforeEach(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(async () => {
  mock.restoreAll();
  await new Promise((r) => server.close(r));
});

describe("Hito 4 · lista con filtros, orden y paginación", () => {
  test("buildQuery arma igualdad, rango, regex escapado, orden y paginación", () => {
    const q = recetaService.buildQuery({ postreId: "1", dificultad: "facil", tiempoDesde: "10", tiempoHasta: "60", nombre: "a.b", sort: "-tiempoMin", page: "2", limit: "5" });
    assert.deepEqual(q.filter, { postreId: 1, dificultad: "facil", tiempoMin: { $gte: 10, $lte: 60 }, nombre: { $regex: "a\\.b", $options: "i" } });
    assert.deepEqual(q.sort, { tiempoMin: -1, _id: -1 });
    assert.equal(q.page, 2);
    assert.equal(q.limit, 5);
  });

  test("GET /api/recetas responde { data, total, page, limit, pages } y count usa el mismo filtro", async () => {
    let filtroLista;
    let filtroCount;
    mock.method(recetaRepository, "findPage", async ({ filter, skip, limit }) => {
      filtroLista = filter;
      assert.equal(skip, 2);
      assert.equal(limit, 2);
      return [{ _id: ID, postreId: 1 }];
    });
    mock.method(recetaRepository, "count", async (filter) => {
      filtroCount = filter;
      return 5;
    });
    const r = await http("GET", "/api/recetas?dificultad=media&page=2&limit=2");
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.body).sort(), ["data", "limit", "page", "pages", "total"]);
    assert.equal(r.body.pages, 3);
    assert.deepEqual(filtroLista, filtroCount);
  });

  for (const [qs, motivo] of [
    ["sort=precio", "campo de orden no permitido"],
    ["page=0", "page menor que 1"],
    ["limit=500", "limit mayor que 50"],
    ["limit=abc", "limit no numérico"],
    ["dificultad=imposible", "dificultad fuera del enum"],
    ["tiempoDesde=90&tiempoHasta=10", "rango invertido"],
    ["postreId=1.5", "postreId no entero"],
    ["page=1&page=2", "parámetro repetido"],
  ]) {
    test(`GET /api/recetas?${qs} → 400 (${motivo})`, async () => {
      const findPage = mock.method(recetaRepository, "findPage", async () => []);
      const r = await http("GET", `/api/recetas?${qs}`);
      assert.equal(r.status, 400);
      assert.equal(findPage.mock.callCount(), 0); // no llega a la base
    });
  }
});

describe("Hito 4 · GET, PATCH y DELETE por id", () => {
  test("GET /:id mal formado → 400 e inexistente → 404", async () => {
    mock.method(recetaRepository, "findById", async () => null);
    assert.equal((await http("GET", "/api/recetas/abc")).status, 400);
    assert.equal((await http("GET", `/api/recetas/${ID}`)).status, 404);
  });

  test("PATCH solo cambia campos de la lista blanca (findById + save)", async () => {
    const d = doc();
    mock.method(recetaRepository, "findById", async () => d);
    const save = mock.method(recetaRepository, "save", async (x) => {
      await x.validate();
      return x;
    });
    const r = await http("PATCH", `/api/recetas/${ID}`, {
      auth: token(ana),
      body: { nombre: "Torta editada", codigo: "REC-999", autorId: 99, postreId: 7 },
    });
    assert.equal(r.status, 200);
    assert.equal(r.body.nombre, "Torta editada");
    assert.equal(r.body.codigo, "REC-010");
    assert.equal(r.body.autorId, ana.id);
    assert.equal(r.body.postreId, 1);
    assert.equal(save.mock.callCount(), 1);
  });

  test("PATCH con valor inválido → 400 y sin campos editables → 400", async () => {
    mock.method(recetaRepository, "findById", async () => doc());
    mock.method(recetaRepository, "save", async (x) => {
      await x.validate(); // la validación real del esquema (tiempoMin máx. 480)
      return x;
    });
    assert.equal((await http("PATCH", `/api/recetas/${ID}`, { auth: token(ana), body: { tiempoMin: 9999 } })).status, 400);
    assert.equal((await http("PATCH", `/api/recetas/${ID}`, { auth: token(ana), body: { codigo: "REC-999" } })).status, 400);
  });

  test("PATCH y DELETE de otro usuario → 403; ADMIN sí puede borrar → 204", async () => {
    mock.method(recetaRepository, "findById", async () => doc());
    const del = mock.method(recetaRepository, "deleteById", async () => 1);
    assert.equal((await http("PATCH", `/api/recetas/${ID}`, { auth: token(otro), body: { nombre: "Ajena" } })).status, 403);
    assert.equal((await http("DELETE", `/api/recetas/${ID}`, { auth: token(otro) })).status, 403);
    assert.equal((await http("DELETE", `/api/recetas/${ID}`, { auth: token(admin) })).status, 204);
    assert.equal(del.mock.callCount(), 1);
  });

  test("DELETE sin token → 401 e inexistente → 404", async () => {
    mock.method(recetaRepository, "findById", async () => null);
    assert.equal((await http("DELETE", `/api/recetas/${ID}`)).status, 401);
    assert.equal((await http("DELETE", `/api/recetas/${ID}`, { auth: token(ana) })).status, 404);
  });
});
