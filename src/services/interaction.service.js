const HttpError = require("../utils/httpError");
const interactionRepository = require("../repositories/interaction.repository");
const userRepository = require("../repositories/user.repository");
const recetaRepository = require("../repositories/receta.repository");

// TALLER · A: reglas de respuestas y «útil»
const checkId = (id, nombre = "de la receta") => {
  if (!recetaRepository.isValidId(id)) throw new HttpError(400, `El id ${nombre} no tiene un formato válido`);
};

const existe = (receta) => {
  if (!receta) throw new HttpError(404, "Receta no encontrada");
  return receta;
};

const getReceta = async (id) => {
  checkId(id);
  return existe(await interactionRepository.findById(id));
};

const estado = (receta, userId) => ({
  recetaId: receta._id,
  helpfulCount: receta.helpfulCount,
  markedByMe: receta.helpfulBy.includes(userId),
});

const addReply = async (user, id, body) => {
  const text = body?.text;
  if (typeof text !== "string" || text.trim().length < 3 || text.trim().length > 300) {
    throw new HttpError(400, "text es obligatorio y debe tener entre 3 y 300 caracteres");
  }
  await getReceta(id); // 404
  const autor = await userRepository.findById(user.id); // el nombre sale de PostgreSQL, no del body
  if (!autor) throw new HttpError(404, "Usuario no encontrado");
  const receta = existe(await interactionRepository.pushReply(id, { userId: user.id, author: autor.name, text }));
  return receta.replies.at(-1); // $push agrega al final
};

const removeReply = async (user, id, replyId) => {
  checkId(replyId, "de la respuesta");
  const receta = await getReceta(id);
  const reply = receta.replies.id(replyId);
  if (!reply) throw new HttpError(404, "Respuesta no encontrada");
  if (reply.userId !== user.id && user.role !== "ADMIN") {
    throw new HttpError(403, "Solo quien respondió o un ADMIN puede borrar la respuesta");
  }
  await interactionRepository.pullReply(id, replyId);
};

const markHelpful = async (user, id) => {
  const receta = await getReceta(id);
  if (receta.autorId === user.id) throw new HttpError(403, "No puedes marcar como útil tu propia receta");
  return estado(existe(await interactionRepository.addHelpful(id, user.id)), user.id);
};

const unmarkHelpful = async (user, id) => {
  checkId(id);
  return estado(existe(await interactionRepository.removeHelpful(id, user.id)), user.id);
};

module.exports = { addReply, removeReply, markHelpful, unmarkHelpful };
