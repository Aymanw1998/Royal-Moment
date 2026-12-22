// /api/dashboard, signed in, inside the hall in effect (the hall's own figures).
//   GET ?month=YYYY-MM -> { ok, dashboard }   (month: the calendar's month; default: this month in Israel)
const express = require("express");
const { protectHall } = require("../../middleware/loadActor");
const dashboard = require("./dashboard.controller");

const router = express.Router();
router.use(...protectHall);
router.get("/", dashboard.get);

module.exports = router;
