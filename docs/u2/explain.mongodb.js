// Hito 4 · Comprobar que la consulta más frecuente usa el índice (playground de VS Code o mongosh)
// Antes: levantar la API una vez (npm run dev) para que Mongoose cree el índice { postreId: 1, createdAt: -1 }
use("dulce_hogar"); // la misma base de MONGODB_URI

// 1. El índice existe
console.log(db.recetas.getIndexes().map((i) => i.name)); // debe incluir "postreId_1_createdAt_-1"

// 2. 50 recetas de prueba repartidas en 5 postres (ids 9001-9005, que no chocan con los reales)
const prueba = Array.from({ length: 50 }, (_, i) => ({
  postreId: 9001 + (i % 5),
  autorId: 1,
  codigo: `REC-${900 + i}`, // REC-900 … REC-949
  nombre: `Receta de prueba ${i + 1}`,
  dificultad: "media",
  tiempoMin: 30 + i,
  ingredientes: [{ nombre: "harina", cantidad: 100, unidad: "g" }],
  alergenos: [],
  createdAt: new Date(Date.UTC(2026, 10, 1 + (i % 28))),
  updatedAt: new Date(),
}));
db.recetas.deleteMany({ postreId: { $gte: 9001, $lte: 9005 } }); // por si quedó de una corrida anterior
db.recetas.insertMany(prueba); // si un código REC-9xx ya existe en sus datos reales, cambien el rango

// 3. La consulta del workload con explain
const plan = db.recetas.find({ postreId: 9001 }).sort({ createdAt: -1 }).explain("executionStats");
console.log(JSON.stringify(plan.queryPlanner.winningPlan, null, 2)); // FETCH → IXSCAN, sin SORT
console.log({
  totalKeysExamined: plan.executionStats.totalKeysExamined,
  totalDocsExamined: plan.executionStats.totalDocsExamined, // ≈ nReturned (10), no 50+
  nReturned: plan.executionStats.nReturned,
});

// 4. Limpieza
db.recetas.deleteMany({ postreId: { $gte: 9001, $lte: 9005 } });
