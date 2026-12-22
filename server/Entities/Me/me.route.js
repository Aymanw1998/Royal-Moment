// /api/me, signed in: the user's own choices.
//   GET /preferences -> { ok, preferences }
//   PUT /preferences   { preset, primary, accent, mode, textSize } -> { ok, preferences } (normalized)
//   PUT /notify        { push?, email? } -> { ok, notify }; email needs an address
//   PUT /profile       { firstName, lastName, phone, email, birth_date, gender, city, street }
//                      -> { ok, user }; the ID (tz) is never changed here
const express = require("express");
const { protect } = require("../../middleware/loadActor");
const { createMeController } = require("./me.controller");

function createMeRouter({ users, protect: signedIn }) {
  const c = createMeController({ users });
  const router = express.Router();
  router.use(...signedIn);
  router.get("/preferences", c.preferences);
  router.put("/preferences", c.savePreferences);
  router.put("/notify", c.notify);
  router.put("/profile", c.profile);
  return router;
}

module.exports = createMeRouter({ users: require("../Users/user.model").UserModelDef, protect });
module.exports.createMeRouter = createMeRouter;
