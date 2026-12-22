// /api/users: the users of the hall in effect, for its manager (and root);
// an employee gets 403.
//   GET  /               -> { ok, users } (by name)
//   GET  /:id            -> { ok, user }
//   POST /               { tz, password, ...profile } -> 201 { ok, user }
//   PUT  /:id            { tz?, active?, ...profile } -> { ok, user }
//   PUT  /:id/password   { password } -> { ok } (the user's sessions end)
const express = require("express");
const { protectHall, requireManager } = require("../../middleware/loadActor");
const users = require("./user.controller");

const router = express.Router();
router.use(...protectHall, requireManager);
router.get("/", users.list);
router.post("/", users.create);
router.get("/:id", users.get);
router.put("/:id", users.update);
router.put("/:id/password", users.setPassword);

module.exports = router;
