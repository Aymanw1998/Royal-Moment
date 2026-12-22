const express = require("express");
const { protectHall } = require("../../middleware/loadActor");
const { logWithSource } = require("../../middleware/logger");
const { normalizeSettings } = require("../../services/businessSettings");

// /api/settings, signed in.
//   GET -> { ok, settings }   (the defaults until the first save)
//   PUT   partial settings -> { ok, settings } | 400 { ok:false, code:"INVALID", field, message }
const SERVER_ERROR = { ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };

function createSettingsRouter({ store, protect: signedIn, notify = () => {}, now = () => new Date() }) {
  const router = express.Router();
  if (signedIn.length) router.use(...signedIn);
  const guard = (name, fn) => async (req, res) => {
    try { return await fn(req, res); } catch (err) {
      logWithSource(`Settings.${name}`, err);
      return res.status(500).json(SERVER_ERROR);
    }
  };

  router.get("/", guard("get", async (req, res) => {
    const { value } = normalizeSettings(await store.get());
    return res.status(200).json({ ok: true, settings: value });
  }));

  router.put("/", guard("save", async (req, res) => {
    const result = normalizeSettings(await store.get(), req.body);
    if (!result.ok) return res.status(400).json({ ok: false, code: "INVALID", field: result.field, message: result.message });
    await store.save({ ...result.value, updatedAt: now(), updatedBy: String(req.actor?.id || "") });
    try { notify("settings", "business"); } catch { /* live updates are best effort */ }
    return res.status(200).json({ ok: true, settings: result.value });
  }));

  return router;
}

// Inside the hall in effect: each hall's own settings.
function mountSettings(deps = {}) {
  const { perHall } = require("../perHall");
  const { protect: signedIn = protectHall, settings = require("./Settings.model").SettingsModelDef, notify = require("../../services/liveHub").notifyChange } = deps;
  const routers = perHall((hallId) => createSettingsRouter({ store: settings.forHall(hallId), protect: [], notify: (entity, id) => notify(entity, id, hallId) }));
  const router = express.Router();
  router.use(...signedIn, routers);
  return router;
}

module.exports = { createSettingsRouter, mountSettings };
