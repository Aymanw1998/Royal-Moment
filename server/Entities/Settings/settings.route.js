// /api/settings, signed in, inside the hall in effect (each hall's own settings).
//   GET -> { ok, settings }   (the defaults until the first save)
//   PUT   partial settings -> { ok, settings } | 400 { ok:false, code:"INVALID", field, message }
const express = require("express");
const { protectHall } = require("../../middleware/loadActor");
const settings = require("./settings.controller");

const router = express.Router();
router.use(...protectHall);
router.get("/", settings.get);
router.put("/", settings.save);

module.exports = router;
