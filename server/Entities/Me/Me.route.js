const express = require("express");
const { protect } = require("../../middleware/loadActor");
const { logWithSource } = require("../../middleware/logger");
const { normalizePreferences } = require("../../utils/preferences");

// /api/me, signed in: the user's own choices.
//   GET /preferences -> { ok, preferences }
//   PUT /preferences   { preset, primary, accent, mode, textSize } -> { ok, preferences } (normalized)
//   PUT /notify        { push?, email? } -> { ok, notify }; email needs an address
const SERVER_ERROR = { ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };
const EMAIL_REQUIRED = { ok: false, code: "EMAIL_REQUIRED", message: "כדי לקבל התראות באימייל יש להוסיף כתובת אימייל" };
const INVALID = { ok: false, code: "INVALID", message: "ערך לא תקין" };

function createMeRouter({ users, protect: signedIn }) {
  const router = express.Router();
  router.use(...signedIn);
  const guard = (name, fn) => async (req, res) => {
    try { return await fn(req, res); } catch (err) {
      logWithSource(`Me.${name}`, err);
      return res.status(500).json(SERVER_ERROR);
    }
  };

  router.get("/preferences", guard("preferences", async (req, res) =>
    res.status(200).json({ ok: true, preferences: normalizePreferences(req.actor.preferences) })));

  router.put("/preferences", guard("savePreferences", async (req, res) => {
    const preferences = normalizePreferences(req.body);
    await users.update(req.actor.id, { preferences });
    return res.status(200).json({ ok: true, preferences });
  }));

  router.put("/notify", guard("notify", async (req, res) => {
    const current = { push: req.actor.notify?.push !== false, email: req.actor.notify?.email === true };
    const body = req.body || {};
    for (const key of ["push", "email"]) {
      if (body[key] !== undefined && typeof body[key] !== "boolean") return res.status(400).json(INVALID);
    }
    const notify = { push: body.push ?? current.push, email: body.email ?? current.email };
    if (notify.email && !req.actor.email) return res.status(400).json(EMAIL_REQUIRED);
    await users.update(req.actor.id, { notify });
    return res.status(200).json({ ok: true, notify });
  }));

  return router;
}

module.exports = createMeRouter({ users: require("../User/User.model").UserModelDef, protect });
module.exports.createMeRouter = createMeRouter;
