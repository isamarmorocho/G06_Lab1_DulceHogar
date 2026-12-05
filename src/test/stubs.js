// Reemplaza Prisma para poder probar SIN PostgreSQL ni MongoDB (ventaja de las capas, hito 5).
// Se carga antes que la app: los repositorios se reemplazan en cada prueba con mock.method.
const path = require("node:path");
const Module = require("node:module");

const fake = (id, exports) => {
  const m = new Module(id);
  m.filename = id;
  m.loaded = true;
  m.exports = exports;
  require.cache[id] = m;
};

class PrismaClientKnownRequestError extends Error {
  constructor(message, { code, meta } = {}) {
    super(message);
    this.code = code;
    this.meta = meta;
  }
}
class PrismaClientValidationError extends Error {}

fake(require.resolve("@prisma/client"), {
  PrismaClient: class {},
  Prisma: { PrismaClientKnownRequestError, PrismaClientValidationError },
});
fake(path.join(__dirname, "../src/db/prisma.js"), {}); // nadie debe usarlo: los repositorios están simulados

process.env.JWT_SECRET = process.env.JWT_SECRET || "secreto-de-pruebas";
process.env.NODE_ENV = "test";

module.exports = { PrismaClientKnownRequestError };
