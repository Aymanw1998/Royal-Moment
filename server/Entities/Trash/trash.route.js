// /api/trash: the recycle bin of the hall in effect, for any of its users (an employee too).
//   GET    /              -> { ok, items }
//   POST   /:id/restore   -> { ok, kind, refId } | 404 | the kind's refusal (e.g. 409)
//   DELETE /:id           -> { ok } (deleted for good) | 404 | 502 PARTS_LEFT
const express = require("express");
const { protectHall } = require("../../middleware/loadActor");
const trash = require("./trash.controller");

const router = express.Router();
router.use(...protectHall);
router.get("/", trash.list);
router.post("/:id/restore", trash.restore);
router.delete("/:id", trash.purge);

module.exports = router;
