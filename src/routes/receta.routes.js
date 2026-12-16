const { Router } = require("express");
const recetaController = require("../controllers/receta.controller");
const { authenticateToken } = require("../middlewares/auth");
const statsController = require("../controllers/stats.controller");
const interactionController = require("../controllers/interaction.controller");

// RUTAS de recetas (MongoDB): solo verbo + URL + middlewares → acción del controlador
// Leer es público; crear, editar y borrar requieren token (editar/borrar: autor o ADMIN, lo decide el servicio)
const router = Router();

router.get("/stats/monthly", statsController.monthly);
router.get("/", recetaController.list);
router.get("/:id", recetaController.getById);
router.post("/", authenticateToken, recetaController.create);
router.patch("/:id", authenticateToken, recetaController.update);
router.delete("/:id", authenticateToken, recetaController.remove);
router.post("/:id/replies", authenticateToken, interactionController.addReply);
router.delete("/:id/replies/:replyId", authenticateToken, interactionController.removeReply);
router.put("/:id/helpful", authenticateToken, interactionController.markHelpful);
router.delete("/:id/helpful", authenticateToken, interactionController.unmarkHelpful);

module.exports = router;
