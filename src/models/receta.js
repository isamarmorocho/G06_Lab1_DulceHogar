const mongoose = require("mongoose");
const validator = require("validator");

// MODELO (no el servicio): define la forma del documento, sus validaciones y su middleware de Mongoose.
// Colección: recetas (MongoDB). El postre vive en PostgreSQL; aquí solo se guarda su id (postreId).

// Ingrediente EMBEBIDO: se lee siempre junto con la receta, casi no cambia y no crece sin límite
const ingredienteSchema = new mongoose.Schema(
  {
    nombre: { type: String, required: [true, "El nombre del ingrediente es obligatorio"], trim: true },
    cantidad: {
      type: Number,
      required: [true, "La cantidad del ingrediente es obligatoria"],
      min: [0.01, "La cantidad debe ser mayor que 0"],
    },
    unidad: {
      type: String,
      required: [true, "La unidad del ingrediente es obligatoria"],
      enum: { values: ["g", "kg", "ml", "l", "unidad", "taza", "cda"], message: "La unidad {VALUE} no es válida" },
    },
  },
  { _id: false }
);

// TALLER · Tarjeta A: respuesta EMBEBIDA (siempre se lee junto con la receta). Tiene su propio _id para poder borrarla
const replySchema = new mongoose.Schema({
  userId: { type: Number, required: true }, // del JWT
  author: { type: String, required: true }, // nombre copiado de PostgreSQL
  text: {
    type: String,
    required: [true, "El texto es obligatorio"],
    trim: true,
    minlength: [3, "El texto debe tener al menos 3 caracteres"],
    maxlength: [300, "El texto no puede superar los 300 caracteres"],
  },
  createdAt: { type: Date, default: Date.now },
});

const recetaSchema = new mongoose.Schema(
  {
    // Referencia lógica a postres.id de PostgreSQL
    postreId: {
      type: Number,
      required: [true, "El postre es obligatorio"],
      min: [1, "El postreId debe ser mayor o igual a 1"],
      // Validación propia 1: debe ser entero
      validate: { validator: (v) => Number.isInteger(v), message: (p) => `${p.value} no es un número entero` },
    },
    // Unidad 2 · Parte 2 (hito 6): autor de la receta = users.id de PostgreSQL.
    // Lo pone el SERVICIO con req.user.id (nunca viene del body).
    // Obligatorio solo en documentos nuevos: las recetas del hito 3 se crearon sin autor y deben poder editarse.
    autorId: {
      type: Number,
      required: [function () { return this.isNew; }, "El autor es obligatorio"],
      validate: { validator: (v) => v == null || Number.isInteger(v), message: (p) => `${p.value} no es un número entero` },
    },
    codigo: {
      type: String,
      required: [true, "El código es obligatorio"],
      trim: true,
      uppercase: true,
      unique: true,
      match: [/^REC-\d{3}$/, "El código debe tener el formato REC-001"],
    },
    nombre: {
      type: String,
      required: [true, "El nombre es obligatorio"],
      trim: true,
      minlength: [3, "El nombre debe tener al menos 3 caracteres"],
      maxlength: [80, "El nombre no puede superar los 80 caracteres"],
    },
    dificultad: {
      type: String,
      enum: { values: ["facil", "media", "dificil"], message: "La dificultad debe ser facil, media o dificil" },
      default: "media",
    },
    tiempoMin: {
      type: Number,
      required: [true, "El tiempo de preparación es obligatorio"],
      min: [5, "El tiempo mínimo es 5 minutos"],
      max: [480, "El tiempo máximo es 480 minutos"],
    },
    ingredientes: {
      type: [ingredienteSchema],
      // Validación propia 2: al menos un ingrediente
      validate: { validator: (v) => Array.isArray(v) && v.length > 0, message: "La receta debe tener al menos un ingrediente" },
    },
    alergenos: [String],
    // TALLER · campo numérico para estadísticas y ranking (tarjetas B y C)
    calificacion: {
      type: Number,
      default: 3, // valor por defecto para recetas sin calificar
      min: [1, "La calificación mínima es 1"],
      max: [5, "La calificación máxima es 5"],
      validate: { validator: (v) => v == null || Number.isInteger(v), message: "La calificación debe ser un entero" },
    },
    // TALLER · Tarjeta A
    replies: { type: [replySchema], default: [] },
    helpfulBy: { type: [Number], default: [] }, // ids de usuario (users.id de PostgreSQL)
    fotoUrl: {
      type: String,
      trim: true,
      // Validación propia 3: usa la librería validator
      validate: { validator: (v) => validator.isURL(v), message: "La foto debe ser una URL válida" },
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: { virtuals: true }, // para que el virtual salga en la respuesta
    id: false,
  }
);

// VIRTUAL: no se guarda en la base; se calcula al leer. 90 min → "1 h 30 min"
recetaSchema.virtual("duracion").get(function () {
  const h = Math.floor(this.tiempoMin / 60);
  const m = this.tiempoMin % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
});

// TALLER · Tarjeta A: cuántos usuarios la marcaron como útil (no se guarda)
recetaSchema.virtual("helpfulCount").get(function () {
  return this.helpfulBy?.length ?? 0;
});

// MIDDLEWARE DE MONGOOSE (va en el esquema y trabaja con el documento: this). Mongoose 9: sin next
// Normaliza los alérgenos: minúsculas, sin espacios y sin repetidos
recetaSchema.pre("validate", function () {
  if (this.alergenos) this.alergenos = [...new Set(this.alergenos.map((a) => a.trim().toLowerCase()).filter(Boolean))];
});

// ÍNDICE COMPUESTO (hito 4) para la consulta más frecuente del workload (hito 2):
// «recetas de un postre, las más recientes primero» → find({ postreId }).sort({ createdAt: -1 })
// La usan GET /api/recetas?postreId=…, GET /api/postres/:id/recetas y el borrado en cascada (deleteMany por postreId).
// Primero el campo de igualdad (postreId) y después el de orden (createdAt).
recetaSchema.index({ postreId: 1, createdAt: -1 });

// TALLER · Tarjeta C: «mis recetas», las más recientes primero
recetaSchema.index({ autorId: 1, createdAt: -1 });

module.exports = mongoose.model("Receta", recetaSchema);
