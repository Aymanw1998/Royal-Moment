// Validation of a user's details, shared by user management (Users.controller)
// and the admin:create script. Every message is Hebrew and names the field.
const { normalizePhone } = require("../../utils/phone");
const { validTz } = require("../../utils/tz");

const MIN_PASSWORD = 8;
const MAX_NAME = 60;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const bad = (field, message, code = "INVALID") => ({ ok: false, status: 400, code, field, message });
const str = (value) => (typeof value === "string" ? value : "");

function validateUser(input, { partial = false } = {}) {
  const src = { ...input };
  src.firstName ??= src.firstname;
  src.lastName ??= src.lastname;
  const has = (key) => !partial || src[key] !== undefined;
  const value = {};

  if (has("tz")) {
    const tz = validTz(str(src.tz));
    if (!tz) return bad("tz", "יש להזין מספר תעודת זהות תקין");
    value.tz = tz;
  }
  for (const [key, label, max] of [
    ["firstName", "שם פרטי", MAX_NAME], ["lastName", "שם משפחה", MAX_NAME],
    ["gender", "מגדר", 40], ["city", "עיר", 100], ["street", "רחוב", 150],
  ]) {
    if (!has(key)) continue;
    if (src[key] != null && typeof src[key] !== "string") return bad(key, label + " לא תקין");
    const name = str(src[key]).trim().replace(/\s+/g, " ");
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
    if (src.phone != null && src.phone !== "" && !phone) return bad("phone", "מספר טלפון לא תקין. יש להזין מספר נייד, למשל 050-1234567");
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

module.exports = { validateUser, validatePassword, findConflict, conflictFromDuplicate, MIN_PASSWORD, MAX_NAME };
