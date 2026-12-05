const HttpError = require("../utils/httpError");
const postreRepository = require("../repositories/postre.repository");
const recetaRepository = require("../repositories/receta.repository"); // U2 · hito 6: borrado coherente

// SERVICIO (Lab 2): misma interfaz que en el Lab 1, pero ahora persiste con Prisma.
// Unidad 2 · hito 5: ya no llama a prisma directamente; usa postreRepository (solo el repositorio habla con la base).
// El controlador y las rutas no cambian.

const FIELDS = ["nombre", "precio", "stock", "categoria"];

// Las validaciones de negocio siguen aquí: Prisma valida tipos, no reglas como precio >= 0
const validate = (data, { partial = false } = {}) => {
  // Validación 1: nombre obligatorio, texto de al menos 3 caracteres
  if (!partial || data.nombre !== undefined) {
    if (typeof data.nombre !== "string" || data.nombre.trim().length < 3)
      return "nombre es obligatorio y debe tener al menos 3 caracteres";
  }
  // Validación 2: precio numérico mayor o igual a 0
  if (!partial || data.precio !== undefined) {
    if (typeof data.precio !== "number" || Number.isNaN(data.precio) || data.precio < 0)
      return "precio debe ser un número mayor o igual a 0";
  }
  // Validación 3 (extra): stock entero mayor o igual a 0 si viene
  if (data.stock !== undefined) {
    if (!Number.isInteger(data.stock) || data.stock < 0)
      return "stock debe ser un entero mayor o igual a 0";
  }
  return null;
};

// Copia solo los campos permitidos (evita que guarden propiedades extrañas)
const pick = (data) =>
  Object.fromEntries(FIELDS.filter((k) => data[k] !== undefined).map((k) => [k, data[k]]));

const list = () => postreRepository.findAll();

const getById = async (id) => {
  const item = await postreRepository.findById(id);
  if (!item) throw new HttpError(404, "Postre no encontrado");
  return item;
};

// Valida (400) y crea. Si el nombre @unique se repite, Prisma lanza P2002 y errorHandler responde 409.
const create = async (data) => {
  const error = validate(data);
  if (error) throw new HttpError(400, error);
  return postreRepository.create(pick(data));
};

// Valida con { partial: true } (400), getById da el 404 y luego actualiza
const update = async (id, data) => {
  const error = validate(data, { partial: true });
  if (error) throw new HttpError(400, error);
  await getById(id); // lanza 404 si no existe
  return postreRepository.update(id, pick(data));
};

// U2 · hito 6 · Borrado coherente entre bases (no hay transacción entre PostgreSQL y MongoDB):
// 1) primero PostgreSQL, que es la base que PUEDE RECHAZAR: 404 si no existe, 409 (P2003) si ya se vendió
// 2) solo si se borró, se borran sus recetas en MongoDB → no quedan recetas huérfanas
const remove = async (id) => {
  const count = await postreRepository.deleteById(id);
  if (count === 0) throw new HttpError(404, "Postre no encontrado");
  await recetaRepository.deleteByPostreId(id);
};

// TRANSACCIÓN: crea todos los registros o ninguno (todo o nada).
// Se validan TODOS antes de abrir la transacción (400 con el número del ítem); un nombre repetido → P2002 → 409 y ROLLBACK
const createMany = async (items) => {
  for (const [i, data] of items.entries()) {
    const error = validate(data);
    if (error) throw new HttpError(400, `Ítem ${i + 1}: ${error}`);
  }
  return postreRepository.createManyInTransaction(items.map(pick));
};

module.exports = { list, getById, create, update, remove, createMany };
