// /api/settings, signed in, inside the hall in effect (each hall's own settings).
//   GET -> { ok, settings }   (the defaults until the first save)
//   PUT   partial settings -> { ok, settings } | 400 { ok:false, code:"INVALID", field, message }
const express = require("express");
const { protectHall } = require("../../middleware/loadActor");
const { createSettingsController } = require("./settings.controller");

function createSettingsRouter({ store, protect: signedIn, notify, now }) {
  const c = createSettingsController({ store, notify, now });
  const router = express.Router();
  if (signedIn.length) router.use(...signedIn);
  router.get("/", c.get);
  router.put("/", c.save);
  return router;
}

function mountSettings(deps = {}) {
  const { perHall } = require("../perHall");
  const { protect: signedIn = protectHall, settings = require("./settings.model").SettingsModelDef, notify = require("../../services/liveHub").notifyChange } = deps;
  const routers = perHall((hallId) => createSettingsRouter({ store: settings.forHall(hallId), protect: [], notify: (entity, id) => notify(entity, id, hallId) }));
  const router = express.Router();
  router.use(...signedIn, routers);
  return router;
}

module.exports = { createSettingsRouter, mountSettings };
