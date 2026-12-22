// User management. Every user is a manager and may manage the others, with two
// limits: nobody deactivates themselves, and at least one user stays active.
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { logWithSource } = require("../../middleware/logger");
const { endAllSessions } = require("../../utils/refreshSessions");
const { afterSuccess } = require("../../utils/loginLockout");
const { validateUser, validatePassword, findConflict, conflictFromDuplicate } = require("./userInput");

const BCRYPT_COST = 10;
const NOT_FOUND = { ok: false, code: "NOT_FOUND", message: "המשתמש לא נמצא" };
const SELF_DEACTIVATE = { ok: false, code: "SELF_DEACTIVATE", message: "אי אפשר להשבית את המשתמש שלך" };
const LAST_ACTIVE = { ok: false, code: "LAST_ACTIVE", message: "חייב להישאר לפחות משתמש פעיל אחד" };
const SERVER_ERROR = { ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };

// A user as the management screen shows it: never the password or sessions.
const managedUser = (user) => ({
  id: String(user._id),
  phone: String(user.phone || ""),
  tz: String(user.tz || ""),
  firstName: String(user.firstName || ""),
  lastName: String(user.lastName || ""),
  email: String(user.email || ""),
  birth_date: user.birth_date ? new Date(user.birth_date).toISOString().slice(0, 10) : null,
  gender: user.gender || "", city: user.city || "", street: user.street || "",
  active: user.active === true,
  createdAt: user.createdAt || null,
});

const byName = (a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, "he");
const send = (res, result) => res.status(result.status).json({ ok: false, code: result.code, field: result.field, message: result.message });

function createUsersController({ users, notify = () => {}, now = () => new Date() }) {
  const guard = (name, fn) => async (req, res) => {
    try {
      return await fn(req, res);
    } catch (err) {
      logWithSource(`Users.${name}`, err);
      return res.status(500).json(SERVER_ERROR);
    }
  };
  // The root user (systemAdmin, created at setup) is shown nowhere: not listed,
  // and to these routes it does not exist. It edits itself on its own profile.
  const load = async (id) => {
    const user = mongoose.isValidObjectId(id) ? await users.findById(id) : null;
    return user && user.systemAdmin !== true ? user : null;
  };
  const changed = (id) => { try { notify("user", String(id)); } catch { /* live updates are best effort */ } };
  // The new password, the sessions ended and the lock cleared.
  const newCredentials = async (user, password) => ({
    password: await bcrypt.hash(password, BCRYPT_COST),
    passwordChangedAt: now(),
    credentialVersion: Number(user.credentialVersion || 0) + 1,
    ...afterSuccess(),
    ...endAllSessions(),
  });

  const list = guard("list", async (req, res) => {
    const rows = (await users.list()).filter((u) => u.systemAdmin !== true).map(managedUser).sort(byName);
    return res.status(200).json({ ok: true, users: rows });
  });

  const get = guard("get", async (req, res) => {
    const user = await load(req.params.id);
    return user ? res.status(200).json({ ok: true, user: managedUser(user) }) : res.status(404).json(NOT_FOUND);
  });

  const create = guard("create", async (req, res) => {
    const checked = validateUser(req.body);
    if (!checked.ok) return send(res, checked);
    const weak = validatePassword(req.body?.password);
    if (weak) return send(res, weak);
    const conflict = await findConflict(users, checked.value);
    if (conflict) return send(res, conflict);
    try {
      const user = await users.create({
        email: "", ...checked.value,
        password: await bcrypt.hash(String(req.body.password), BCRYPT_COST),
        active: true, credentialVersion: 0, passwordChangedAt: now(),
        notify: { push: true, email: false },
      });
      changed(user._id);
      return res.status(201).json({ ok: true, user: managedUser(user) });
    } catch (err) {
      const duplicate = conflictFromDuplicate(err);
      if (duplicate) return send(res, duplicate);
      throw err;
    }
  });

  const update = guard("update", async (req, res) => {
    const user = await load(req.params.id);
    if (!user) return res.status(404).json(NOT_FOUND);
    const checked = validateUser(req.body, { partial: true });
    if (!checked.ok) return send(res, checked);
    const patch = { ...checked.value };
    const conflict = await findConflict(users, patch, user._id);
    if (conflict) return send(res, conflict);

    if (patch.active === false && user.active === true) {
      if (String(user._id) === String(req.actor.id)) return res.status(409).json(SELF_DEACTIVATE);
      if ((await users.countActive()) <= 1) return res.status(409).json(LAST_ACTIVE);
      // The user's tokens and devices end with the deactivation.
      patch.credentialVersion = Number(user.credentialVersion || 0) + 1;
      Object.assign(patch, endAllSessions());
    }
    try {
      const saved = await users.update(user._id, patch);
      // Two managers deactivating each other at once could both pass the count
      // above; whoever finds nobody active afterwards puts their user back as it was.
      if (patch.active === false && user.active === true && (await users.countActive()) === 0) {
        await users.update(user._id, { active: true, credentialVersion: user.credentialVersion, refreshHashes: user.refreshHashes || [] });
        return res.status(409).json(LAST_ACTIVE);
      }
      changed(user._id);
      return res.status(200).json({ ok: true, user: managedUser(saved) });
    } catch (err) {
      const duplicate = conflictFromDuplicate(err);
      if (duplicate) return send(res, duplicate);
      throw err;
    }
  });

  const setPassword = guard("setPassword", async (req, res) => {
    const user = await load(req.params.id);
    if (!user) return res.status(404).json(NOT_FOUND);
    const weak = validatePassword(req.body?.password);
    if (weak) return send(res, weak);
    await users.update(user._id, await newCredentials(user, String(req.body.password)));
    changed(user._id);
    return res.status(200).json({ ok: true, message: "הסיסמה עודכנה" });
  });

  return { list, get, create, update, setPassword };
}

module.exports = { createUsersController, managedUser };
