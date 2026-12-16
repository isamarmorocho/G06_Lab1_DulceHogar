const prisma = require("../db/prisma");

// REPOSITORIO de usuarios (PostgreSQL). Solo se pide el nombre: nunca la contraseña
const findById = (id) => prisma.user.findUnique({ where: { id }, select: { id: true, name: true } });

module.exports = { findById };
