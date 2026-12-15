// Fase 1 del Taller U2: pone valores por defecto a las recetas que ya existían. Se puede repetir.
// Uso: node scripts/u2-taller-defaults.js
require("dotenv").config();
const mongoose = require("mongoose");
const connectMongo = require("../src/db/mongo");
const Receta = require("../src/models/receta");

const main = async () => {
  await connectMongo();
  for (const [campo, valor] of Object.entries({ calificacion: 3, replies: [], helpfulBy: [] })) {
    const r = await Receta.updateMany({ [campo]: { $exists: false } }, { $set: { [campo]: valor } }, { timestamps: false });
    console.log(`${campo}: ${r.modifiedCount} recetas actualizadas`);
  }
  await Receta.createIndexes();
  await mongoose.disconnect();
};

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
