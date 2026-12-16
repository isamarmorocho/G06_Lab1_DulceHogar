const { Router } = require("express");
const rankingController = require("../controllers/ranking.controller");
const { authenticateToken } = require("../middlewares/auth");

// TALLER U2 · C
const router = Router();

router.get("/me/recetas", authenticateToken, rankingController.misRecetas);

module.exports = router;
