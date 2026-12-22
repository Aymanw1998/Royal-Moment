const express = require("express");
const { protect } = require("../../middleware/loadActor");
const { logWithSource } = require("../../middleware/logger");
const { normalizePreferences } = require("../../utils/preferences");
const { validateUser, findConflict, conflictFromDuplicate } = require("../Users/user.controller");

// /api/me, signed in: the user's own choices.
//   GET /preferences -> { ok, preferences }
//   PUT /preferences   { preset, primary, accent, mode, textSize } -> { ok, preferences } (normalized)
//   PUT /notify        { push?, email? } -> { ok, notify }; email needs an address
//   PUT /profile       { firstName, lastName, phone, email, birth_date, gender, city, street }
//                      -> { ok, user }; the ID (tz) is never changed here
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

  const PROFILE = ["firstName", "lastName", "phone", "email", "birth_date", "gender", "city", "street"];
  const profileOf = (u) => ({
    tz: String(u.tz || ""), firstName: String(u.firstName || ""), lastName: String(u.lastName || ""),
    phone: String(u.phone || ""), email: String(u.email || ""),
    birth_date: u.birth_date ? new Date(u.birth_date).toISOString().slice(0, 10) : null,
    gender: String(u.gender || ""), city: String(u.city || ""), street: String(u.street || ""),
  });
  router.put("/profile", guard("profile", async (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const input = Object.fromEntries(PROFILE.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));
    const checked = validateUser(input, { partial: true });
    if (!checked.ok) return res.status(checked.status).json(checked);
    if (checked.value.firstName === "") {
      return res.status(400).json({ ok: false, code: "INVALID", field: "firstName", message: "יש להזין שם פרטי" });
    }
    const conflict = await findConflict(users, checked.value, req.actor.id);
    if (conflict) return res.status(conflict.status).json(conflict);
    try {
      await users.update(req.actor.id, checked.value);
    } catch (err) {
      const duplicate = conflictFromDuplicate(err);
      if (duplicate) return res.status(duplicate.status).json(duplicate);
      throw err;
    }
    return res.status(200).json({ ok: true, user: profileOf(await users.findById(req.actor.id)) });
  }));

  return router;
}

module.exports = createMeRouter({ users: require("../Users/user.model").UserModelDef, protect });
module.exports.createMeRouter = createMeRouter;
