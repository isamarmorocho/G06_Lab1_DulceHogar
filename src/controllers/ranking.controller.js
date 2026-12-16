const rankingService = require("../services/ranking.service");

// TALLER · C: solo HTTP
const ranking = async (req, res, next) => {
  try {
    res.json(await rankingService.ranking(req.query));
  } catch (err) {
    next(err);
  }
};

const misRecetas = async (req, res, next) => {
  try {
    res.json(await rankingService.misRecetas(req.user.id, req.query)); // el id sale del token
  } catch (err) {
    next(err);
  }
};

module.exports = { ranking, misRecetas };
