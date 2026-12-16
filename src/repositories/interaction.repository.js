const Receta = require("../models/receta");

// TALLER · A: cada cambio es UNA sola escritura atómica; no se lee el arreglo para volver a guardarlo
const OPCIONES = { returnDocument: "after", runValidators: true };

const findById = (id) => Receta.findById(id);

const pushReply = (id, reply) => Receta.findByIdAndUpdate(id, { $push: { replies: reply } }, OPCIONES);

const pullReply = (id, replyId) => Receta.findByIdAndUpdate(id, { $pull: { replies: { _id: replyId } } }, OPCIONES);

// $addToSet: si el id ya está, no lo repite (idempotente)
const addHelpful = (id, userId) => Receta.findByIdAndUpdate(id, { $addToSet: { helpfulBy: userId } }, OPCIONES);

const removeHelpful = (id, userId) => Receta.findByIdAndUpdate(id, { $pull: { helpfulBy: userId } }, OPCIONES);

module.exports = { findById, pushReply, pullReply, addHelpful, removeHelpful };
