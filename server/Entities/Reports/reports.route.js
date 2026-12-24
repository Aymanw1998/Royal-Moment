// /api/reports: signed in, inside the hall in effect, at the address with money only.
//   GET /?from&to        -> { ok, report }  (services/report)
//   GET /excel?from&to   -> the same as an .xlsx file
const express = require("express");
const { protectHall } = require("../../middleware/loadActor");
const { refuseMoney } = require("../../middleware/moneySite");
const reports = require("./report.controller");

const router = express.Router();
router.use(...protectHall, refuseMoney);
router.get("/", reports.get);
router.get("/excel", reports.excel);

module.exports = router;
