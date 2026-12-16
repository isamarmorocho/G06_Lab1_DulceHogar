const { Router } = require("express");
const recetaController = require("../controllers/receta.controller");
const { authenticateToken } = require("../middlewares/auth");
const statsController = require("../controllers/stats.controller");

// RUTAS de recetas (MongoDB): solo verbo + URL + middlewares → acción del controlador
// Leer es público; crear, editar y borrar requieren token (editar/borrar: autor o ADMIN, lo decide el servicio)
const router = Router();

router.get("/stats/monthly", statsController.monthly);
router.get("/", recetaController.list);
router.get("/:id", recetaController.getById);
router.post("/", authenticateToken, recetaController.create);
router.patch("/:id", authenticateToken, recetaController.update);
router.delete("/:id", authenticateToken, recetaController.remove);

module.exports = router;
