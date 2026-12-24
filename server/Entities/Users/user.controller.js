// The users of the hall in effect (req.hallId), managed by its manager (or by
// root inside the hall). A new user is always an employee of that hall: only
// root makes a hall's manager (Halls.route). Two limits: nobody deactivates
// themselves, and at least one of the hall's users stays active. A user of
// another hall, and root, do not exist here (404).
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { logWithSource } = require("../../middleware/logger");
const { endAllSessions } = require("../../utils/refreshSessions");
const { afterSuccess } = require("../../utils/loginLockout");
const { normalizePhone } = require("../../utils/phone");
const { validTz } = require("../../utils/tz");

// ---- input: a user's details (shared with Me and the admin:create script) ----
const MIN_PASSWORD = 8;
const MAX_NAME = 60;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const bad = (field, message, code = "INVALID") => ({ ok: false, status: 400, code, field, message });
const str = (value) => (typeof value === "string" ? value : "");

function validateUser(input, { partial = false, root = false } = {}) {
  const src = { ...input };
  src.firstName ??= src.firstname;
  src.lastName ??= src.lastname;
  const has = (key) => !partial || src[key] !== undefined;
  const value = {};

  if (has("tz")) {
    const tz = validTz(str(src.tz));
    if (!tz || (tz === "000000000" && !root)) return bad("tz", "יש להזין מספר תעודת זהות תקין");
    value.tz = tz;
  }
  for (const [key, label, max] of [
    ["firstName", "שם פרטי", MAX_NAME], ["lastName", "שם משפחה", MAX_NAME],
    ["gender", "מגדר", 40], ["city", "עיר", 100], ["street", "רחוב", 150],
  ]) {
    if (!has(key)) continue;
    if (src[key] != null && typeof src[key] !== "string") return bad(key, label + " לא תקין");
    const name = str(src[key]).trim().replace(/\s+/g, " ");
    // The full name is required, for a new user and when it is changed.
    if (!name && (key === "firstName" || key === "lastName")) return bad(key, "יש להזין " + label);
    if (name.length > max) return bad(key, label + " ארוך מדי (עד " + max + " תווים)");
    value[key] = name;
  }
  if (has("birth_date")) {
    const raw = src.birth_date ?? "";
    if (typeof raw !== "string") return bad("birth_date", "תאריך הלידה אינו תקין");
    const date = new Date(raw + "T00:00:00Z");
    if (raw !== "" && (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== raw || date > new Date())) {
      return bad("birth_date", "תאריך הלידה אינו תקין");
    }
    value.birth_date = raw ? date : null;
  }
  if (has("phone")) {
    const phone = normalizePhone(src.phone);
    if (src.phone != null && src.phone !== "" && !phone) return bad("phone", "מספר טלפון לא תקין. יש להזין מספר נייד, למשל 050-123-4567");
    value.phone = phone;
  }
  if (src.email !== undefined && src.email !== null) {
    const email = str(src.email).trim().toLowerCase();
    if (email && !EMAIL.test(email)) return bad("email", "כתובת אימייל לא תקינה");
    if (email || partial) value.email = email;
  }
  if (partial && src.active !== undefined) {
    if (typeof src.active !== "boolean") return bad("active", "ערך לא תקין");
    value.active = src.active;
  }
  return { ok: true, value };
}

function validatePassword(password) {
  return str(password).length >= MIN_PASSWORD ? null : bad("password", `הסיסמה צריכה להכיל לפחות ${MIN_PASSWORD} תווים`, "WEAK_PASSWORD");
}

// A phone, ID number or email already used by another user -> a 409, else null.
async function findConflict(users, value, exceptId = null) {
  const checks = [
    ["phone", "PHONE_TAKEN", "מספר הטלפון כבר רשום אצל משתמש אחר"],
    ["tz", "TZ_TAKEN", "תעודת הזהות כבר רשומה אצל משתמש אחר"],
    ["email", "EMAIL_TAKEN", "כתובת האימייל כבר רשומה אצל משתמש אחר"],
  ];
  for (const [field, code, message] of checks) {
    if (!value[field]) continue;
    const other = await users.findOne({ [field]: value[field] });
    if (other && String(other._id) !== String(exceptId)) return { ok: false, status: 409, code, field, message };
  }
  return null;
}

// A duplicate-key error from the unique indexes (a race between two saves) -> the same 409.
function conflictFromDuplicate(err) {
  if (err?.code !== 11000) return null;
  const key = Object.keys(err.keyPattern || err.keyValue || {})[0] || "phone";
  const field = ["phone", "tz", "email"].includes(key) ? key : "phone";
  const messages = { phone: ["PHONE_TAKEN", "מספר הטלפון כבר רשום אצל משתמש אחר"], tz: ["TZ_TAKEN", "תעודת הזהות כבר רשומה אצל משתמש אחר"], email: ["EMAIL_TAKEN", "כתובת האימייל כבר רשומה אצל משתמש אחר"] };
  const [code, message] = messages[field];
  return { ok: false, status: 409, code, field, message };
}

// ---- the controller ----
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
  role: user.role === "manager" ? "manager" : "employee",
  createdAt: user.createdAt || null,
});

const byName = (a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, "he");
const send = (res, result) => res.status(result.status).json({ ok: false, code: result.code, field: result.field, message: result.message });

// The users of the hall in effect (the model, the live channel and the clock
// are read when a request comes).
const users = require("./user.model").UserModelDef;
const notify = (...args) => require("../../services/liveHub").notifyChange(...args);
const now = () => require("../../utils/clock").now();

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
const ofHall = (user, req) => user && user.systemAdmin !== true && String(user.hallId || "") === String(req.hallId);
const load = async (id, req) => {
  const user = mongoose.isValidObjectId(id) ? await users.findById(id) : null;
  return ofHall(user, req) ? user : null;
};
const activeInHall = (req) => users.countActive({ hallId: String(req.hallId) });
const changed = (id, req) => { try { notify("user", String(id), String(req.hallId)); } catch { /* live updates are best effort */ } };
// The new password, the sessions ended and the lock cleared.
const newCredentials = async (user, password) => ({
  password: await bcrypt.hash(password, BCRYPT_COST),
  passwordChangedAt: now(),
  credentialVersion: Number(user.credentialVersion || 0) + 1,
  ...afterSuccess(),
  ...endAllSessions(),
});

const list = guard("list", async (req, res) => {
  const rows = (await users.list()).filter((u) => ofHall(u, req)).map(managedUser).sort(byName);
  return res.status(200).json({ ok: true, users: rows });
});

const get = guard("get", async (req, res) => {
  const user = await load(req.params.id, req);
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
      notify: { push: true, emailOff: false },
      hallId: String(req.hallId), role: "employee",
    });
    changed(user._id, req);
    return res.status(201).json({ ok: true, user: managedUser(user) });
  } catch (err) {
    const duplicate = conflictFromDuplicate(err);
    if (duplicate) return send(res, duplicate);
    throw err;
  }
});

const update = guard("update", async (req, res) => {
  const user = await load(req.params.id, req);
  if (!user) return res.status(404).json(NOT_FOUND);
  const checked = validateUser(req.body, { partial: true });
  if (!checked.ok) return send(res, checked);
  const patch = { ...checked.value };
  const conflict = await findConflict(users, patch, user._id);
  if (conflict) return send(res, conflict);

  if (patch.active === false && user.active === true) {
    if (String(user._id) === String(req.actor.id)) return res.status(409).json(SELF_DEACTIVATE);
    if ((await activeInHall(req)) <= 1) return res.status(409).json(LAST_ACTIVE);
    // The user's tokens and devices end with the deactivation.
    patch.credentialVersion = Number(user.credentialVersion || 0) + 1;
    Object.assign(patch, endAllSessions());
  }
  try {
    const saved = await users.update(user._id, patch);
    // Two managers deactivating each other at once could both pass the count
    // above; whoever finds nobody active afterwards puts their user back as it was.
    if (patch.active === false && user.active === true && (await activeInHall(req)) === 0) {
      await users.update(user._id, { active: true, credentialVersion: user.credentialVersion, refreshHashes: user.refreshHashes || [] });
      return res.status(409).json(LAST_ACTIVE);
    }
    changed(user._id, req);
    return res.status(200).json({ ok: true, user: managedUser(saved) });
  } catch (err) {
    const duplicate = conflictFromDuplicate(err);
    if (duplicate) return send(res, duplicate);
    throw err;
  }
});

const setPassword = guard("setPassword", async (req, res) => {
  const user = await load(req.params.id, req);
  if (!user) return res.status(404).json(NOT_FOUND);
  const weak = validatePassword(req.body?.password);
  if (weak) return send(res, weak);
  await users.update(user._id, await newCredentials(user, String(req.body.password)));
  changed(user._id, req);
  return res.status(200).json({ ok: true, message: "הסיסמה עודכנה" });
});


module.exports = { list, get, create, update, setPassword, managedUser, validateUser, validatePassword, findConflict, conflictFromDuplicate, MIN_PASSWORD, MAX_NAME };
