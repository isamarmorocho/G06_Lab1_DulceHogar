const prisma = require("../db/prisma");

// REPOSITORIO de postres (PostgreSQL con Prisma): el único archivo que llama a prisma.postre.
// Lo usan el servicio de postres y, en el hito 6, el de recetas (para validar y unir datos entre bases).

const findAll = () => prisma.postre.findMany({ orderBy: { id: "asc" } });

const findById = (id) => prisma.postre.findUnique({ where: { id } });

// UNA sola consulta para varios ids: WHERE id IN (…) → evita el problema N+1
const findManyByIds = (ids) =>
  prisma.postre.findMany({
    where: { id: { in: ids } },
    select: { id: true, nombre: true, precio: true, stock: true },
  });

const create = (data) => prisma.postre.create({ data });

const update = (id, data) => prisma.postre.update({ where: { id }, data });

// deleteMany no lanza error si no existe: devuelve cuántos borró.
// Si el postre ya se vendió, la FK con onDelete: Restrict lanza P2003 y errorHandler responde 409.
const deleteById = async (id) => (await prisma.postre.deleteMany({ where: { id } })).count;

// TRANSACCIÓN: crea todos o ninguno
const createManyInTransaction = (items) =>
  prisma.$transaction(async (tx) => {
    const created = [];
    for (const data of items) created.push(await tx.postre.create({ data }));
    return created;
  });

module.exports = { findAll, findById, findManyByIds, create, update, deleteById, createManyInTransaction };
