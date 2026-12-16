const interactionService = require("../services/interaction.service");

// TALLER · A: solo HTTP
const addReply = async (req, res, next) => {
  try {
    res.status(201).json(await interactionService.addReply(req.user, req.params.id, req.body));
  } catch (err) {
    next(err);
  }
};

const removeReply = async (req, res, next) => {
  try {
    await interactionService.removeReply(req.user, req.params.id, req.params.replyId);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
};

const markHelpful = async (req, res, next) => {
  try {
    res.json(await interactionService.markHelpful(req.user, req.params.id));
  } catch (err) {
    next(err);
  }
};

const unmarkHelpful = async (req, res, next) => {
  try {
    res.json(await interactionService.unmarkHelpful(req.user, req.params.id));
  } catch (err) {
    next(err);
  }
};

module.exports = { addReply, removeReply, markHelpful, unmarkHelpful };
