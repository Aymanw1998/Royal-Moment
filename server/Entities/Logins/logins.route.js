// /api/logins: the sign-in history of every user, for root only (404 to anyone else).
//   GET /?from&to&result=ok|failed&hallId&q&page -> { ok, page, pageSize, total, items }
const express = require("express");
const { protect, requireRoot } = require("../../middleware/loadActor");
const logins = require("./login.controller");

const router = express.Router();
router.use(...protect, requireRoot);
router.get("/", logins.list);

module.exports = router;
