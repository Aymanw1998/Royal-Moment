const express = require("express");
const { protectHall, requireManager } = require("../../middleware/loadActor");
const { createUsersController } = require("./Users.controller");

// /api/users: the users of the hall in effect, for its manager (and root);
// an employee gets 403.
//   GET  /               -> { ok, users } (by name)
//   GET  /:id            -> { ok, user }
//   POST /               { tz, password, ...profile } -> 201 { ok, user }
//   PUT  /:id            { tz?, active?, ...profile } -> { ok, user }
//   PUT  /:id/password   { password } -> { ok } (the user's sessions end)
function createUsersRouter({ users, protect: signedIn, notify, now }) {
  const controller = createUsersController({ users, notify, now });
  const router = express.Router();
  router.use(...signedIn, requireManager);
  router.get("/", controller.list);
  router.post("/", controller.create);
  router.get("/:id", controller.get);
  router.put("/:id", controller.update);
  router.put("/:id/password", controller.setPassword);
  return router;
}

module.exports = createUsersRouter({
  users: require("../User/User.model").UserModelDef,
  protect: protectHall,
  notify: require("../../services/liveHub").notifyChange,
});
module.exports.createUsersRouter = createUsersRouter;
