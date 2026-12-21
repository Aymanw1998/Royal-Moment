const express = require("express");
const { protect } = require("../../middleware/loadActor");
const { logWithSource } = require("../../middleware/logger");
const { normalizeSettings } = require("../../services/businessSettings");

// /api/settings, signed in.
//   GET -> { ok, settings }   (the defaults until the first save)
//   PUT   partial settings -> { ok, settings } | 400 { ok:false, code:"INVALID", field, message }
const SERVER_ERROR = { ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };

function createSettingsRouter({ store, protect: signedIn, notify = () => {}, now = () => new Date() }) {
  const router = express.Router();
  router.use(...signedIn);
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

module.exports = createSettingsRouter({
  store: require("./Settings.model").SettingsModelDef,
  protect,
  notify: require("../../services/liveHub").notifyChange,
});
module.exports.createSettingsRouter = createSettingsRouter;
