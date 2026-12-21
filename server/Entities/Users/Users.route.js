const express = require("express");
const { protect } = require("../../middleware/loadActor");
const { createUsersController } = require("./Users.controller");

// /api/users, signed in (every user is a manager).
//   GET  /               -> { ok, users } (by name)
//   GET  /:id            -> { ok, user }
//   POST /               { firstName, lastName, phone, tz?, email?, password } -> 201 { ok, user }
//   PUT  /:id            { firstName?, lastName?, phone?, tz?, email?, active? } -> { ok, user }
//   PUT  /:id/password   { password } -> { ok } (the user's sessions end)
function createUsersRouter({ users, protect: signedIn, notify, now }) {
  const controller = createUsersController({ users, notify, now });
  const router = express.Router();
  router.use(...signedIn);
  router.get("/", controller.list);
  router.post("/", controller.create);
  router.get("/:id", controller.get);
  router.put("/:id", controller.update);
  router.put("/:id/password", controller.setPassword);
  return router;
}

module.exports = createUsersRouter({
  users: require("../User/User.model").UserModelDef,
  protect,
  notify: require("../../services/liveHub").notifyChange,
});
module.exports.createUsersRouter = createUsersRouter;
