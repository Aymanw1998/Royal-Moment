// The business settings of the hall in effect. The values are checked and
// merged by services/businessSettings (shared with the bookings and payments).
const { logWithSource } = require("../../middleware/logger");
const { normalizeSettings } = require("../../services/businessSettings");
const { SettingsModelDef } = require("./settings.model");
const hub = require("../../services/liveHub");
const clock = require("../../utils/clock");

const SERVER_ERROR = { ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };
const store = (req) => SettingsModelDef.forHall(req.hallId);

const guard = (name, fn) => async (req, res) => {
  try { return await fn(req, res); } catch (err) {
    logWithSource(`Settings.${name}`, err);
    return res.status(500).json(SERVER_ERROR);
  }
};

// The defaults until the first save.
const get = guard("get", async (req, res) => {
  const { value } = normalizeSettings(await store(req).get());
  return res.status(200).json({ ok: true, settings: value });
});

const save = guard("save", async (req, res) => {
  const result = normalizeSettings(await store(req).get(), req.body);
  if (!result.ok) return res.status(400).json({ ok: false, code: "INVALID", field: result.field, message: result.message });
  await store(req).save({ ...result.value, updatedAt: clock.now(), updatedBy: String(req.actor?.id || "") });
  try { hub.notifyChange("settings", "business", req.hallId); } catch { /* live updates are best effort */ }
  return res.status(200).json({ ok: true, settings: result.value });
});

module.exports = { get, save };
