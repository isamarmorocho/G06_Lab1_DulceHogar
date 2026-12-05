// Pruebas de recetas SIN levantar MongoDB ni PostgreSQL: se simulan los repositorios (hito 5).
// Correr: npm test
require("./stubs");
const { test, describe, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

const app = require("../src/app");
const Receta = require("../src/models/receta");
const recetaRepository = require("../src/repositories/receta.repository");
const postreRepository = require("../src/repositories/postre.repository");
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
    mock.method(postreRepository, "findManyByIds", async () => [{ id: 1, nombre: "Torta" }]);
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

describe("Hito 6 · PostgreSQL y MongoDB juntos", () => {
  const { PrismaClientKnownRequestError } = require("./stubs");

  test("POST valida en PostgreSQL: postre inexistente → 404 y no escribe en MongoDB", async () => {
    mock.method(postreRepository, "findById", async () => null);
    const create = mock.method(recetaRepository, "create", async (d) => d);
    const r = await http("POST", "/api/recetas", { auth: token(ana), body: recetaValida({ postreId: 999999 }) });
    assert.equal(r.status, 404);
    assert.equal(create.mock.callCount(), 0);
  });

  test("POST: primero 400 (documento inválido) sin consultar PostgreSQL; sin token → 401", async () => {
    const findById = mock.method(postreRepository, "findById", async () => ({ id: 1 }));
    const r = await http("POST", "/api/recetas", { auth: token(ana), body: {} });
    assert.equal(r.status, 400);
    assert.ok(r.body.errors.some((e) => e.campo === "postreId"));
    assert.equal(findById.mock.callCount(), 0);
    assert.equal((await http("POST", "/api/recetas", { body: recetaValida() })).status, 401);
  });

  test("POST válido → 201 y el autor sale del token aunque el body envíe otro", async () => {
    mock.method(postreRepository, "findById", async () => ({ id: 1 }));
    const create = mock.method(recetaRepository, "create", async (d) => new Receta(d));
    const r = await http("POST", "/api/recetas", { auth: token(ana), body: recetaValida({ autorId: 999 }) });
    assert.equal(r.status, 201);
    assert.equal(r.body.autorId, ana.id);
    assert.equal(create.mock.calls[0].arguments[0].autorId, ana.id);
    assert.equal(r.body.duracion, "1 h 30 min");
  });

  test("GET /api/recetas une los postres con UNA consulta IN (sin N+1) aunque haya 50 recetas", async () => {
    const recetas = Array.from({ length: 50 }, (_, i) => ({ _id: String(i), postreId: (i % 3) + 1 }));
    mock.method(recetaRepository, "findPage", async () => recetas);
    mock.method(recetaRepository, "count", async () => 50);
    const findManyByIds = mock.method(postreRepository, "findManyByIds", async (ids) => ids.filter((id) => id !== 3).map((id) => ({ id, nombre: `P${id}` })));
    const findById = mock.method(postreRepository, "findById", async () => ({}));
    const r = await http("GET", "/api/recetas?limit=50");
    assert.equal(r.status, 200);
    assert.equal(findManyByIds.mock.callCount(), 1);
    assert.equal(findById.mock.callCount(), 0);
    assert.deepEqual(findManyByIds.mock.calls[0].arguments[0].sort(), [1, 2, 3]);
    assert.equal(r.body.data[0].postre.nombre, "P1");
    assert.equal(r.body.data[2].postre, null); // postre 3 ya no existe
  });

  test("GET /api/postres/:id/recetas → postre + resumen del aggregate + recetas", async () => {
    mock.method(postreRepository, "findById", async (id) => ({ id, nombre: "Brownie" }));
    mock.method(recetaRepository, "statsByPostre", async () => [
      { _id: "facil", total: 1, tiempoPromedio: 30 },
      { _id: "media", total: 3, tiempoPromedio: 70 },
    ]);
    mock.method(recetaRepository, "findByPostre", async (postreId, limit) => {
      assert.equal(postreId, 3);
      assert.equal(limit, 10);
      return [{ postreId: 3 }];
    });
    const r = await http("GET", "/api/postres/3/recetas");
    assert.equal(r.status, 200);
    assert.equal(r.body.postre.nombre, "Brownie");
    assert.equal(r.body.resumen.totalRecetas, 4);
    assert.equal(r.body.resumen.tiempoPromedio, 60);
    assert.equal(r.body.resumen.porDificultad.length, 2);
    assert.equal(r.body.data.length, 1);
  });

  test("GET /api/postres/:id/recetas: postre inexistente → 404 sin consultar MongoDB; id inválido → 400", async () => {
    mock.method(postreRepository, "findById", async () => null);
    const stats = mock.method(recetaRepository, "statsByPostre", async () => []);
    assert.equal((await http("GET", "/api/postres/999999/recetas")).status, 404);
    assert.equal((await http("GET", "/api/postres/abc/recetas")).status, 400);
    assert.equal(stats.mock.callCount(), 0);
  });

  test("DELETE /api/postres/:id: primero PostgreSQL y después borra sus recetas en MongoDB", async () => {
    const orden = [];
    mock.method(postreRepository, "deleteById", async () => (orden.push("postgres"), 1));
    mock.method(recetaRepository, "deleteByPostreId", async (id) => (orden.push(`mongo:${id}`), 2));
    const r = await http("DELETE", "/api/postres/5", { auth: token(admin) });
    assert.equal(r.status, 204);
    assert.deepEqual(orden, ["postgres", "mongo:5"]);
  });

  test("DELETE /api/postres/:id vendido (FK Restrict) → 409 y sus recetas NO se borran", async () => {
    mock.method(postreRepository, "deleteById", async () => {
      throw new PrismaClientKnownRequestError("FK", { code: "P2003" });
    });
    const delRecetas = mock.method(recetaRepository, "deleteByPostreId", async () => 0);
    assert.equal((await http("DELETE", "/api/postres/3", { auth: token(admin) })).status, 409);
    assert.equal(delRecetas.mock.callCount(), 0);
  });

  test("DELETE /api/postres/:id inexistente → 404 y no toca MongoDB", async () => {
    mock.method(postreRepository, "deleteById", async () => 0);
    const delRecetas = mock.method(recetaRepository, "deleteByPostreId", async () => 0);
    assert.equal((await http("DELETE", "/api/postres/999999", { auth: token(admin) })).status, 404);
    assert.equal(delRecetas.mock.callCount(), 0);
  });
});
