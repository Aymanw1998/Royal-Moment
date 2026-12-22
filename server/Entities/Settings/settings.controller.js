// The business settings of the hall in effect. The values are checked and
// merged by services/businessSettings (shared with the bookings and payments).
const { logWithSource } = require("../../middleware/logger");
const { normalizeSettings } = require("../../services/businessSettings");

const SERVER_ERROR = { ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };

// store: one hall's settings (settings.model forHall).
function createSettingsController({ store, notify = () => {}, now = () => new Date() }) {
  const guard = (name, fn) => async (req, res) => {
    try { return await fn(req, res); } catch (err) {
      logWithSource(`Settings.${name}`, err);
      return res.status(500).json(SERVER_ERROR);
    }
  };
  return {
    // The defaults until the first save.
    get: guard("get", async (req, res) => {
      const { value } = normalizeSettings(await store.get());
      return res.status(200).json({ ok: true, settings: value });
    }),
    save: guard("save", async (req, res) => {
      const result = normalizeSettings(await store.get(), req.body);
      if (!result.ok) return res.status(400).json({ ok: false, code: "INVALID", field: result.field, message: result.message });
      await store.save({ ...result.value, updatedAt: now(), updatedBy: String(req.actor?.id || "") });
      try { notify("settings", "business"); } catch { /* live updates are best effort */ }
      return res.status(200).json({ ok: true, settings: result.value });
    }),
  };
}

module.exports = { createSettingsController };
