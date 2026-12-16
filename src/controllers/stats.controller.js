const statsService = require("../services/stats.service");

// TALLER · B: solo HTTP
const summary = async (req, res, next) => {
  try {
    res.json(await statsService.summary(req.params.id, req.query));
  } catch (err) {
    next(err);
  }
};

const monthly = async (req, res, next) => {
  try {
    res.json(await statsService.monthly(req.query));
  } catch (err) {
    next(err);
  }
};

module.exports = { summary, monthly };
