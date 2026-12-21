// Validation of a user's details, shared by user management (Users.controller)
// and the admin:create script. Every message is Hebrew and names the field.
const { normalizePhone } = require("../../utils/phone");
const { validTz } = require("../../utils/tz");

const MIN_PASSWORD = 8;
const MAX_NAME = 60;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const bad = (field, message, code = "INVALID") => ({ ok: false, status: 400, code, field, message });
const str = (value) => (typeof value === "string" ? value : "");

// A user's details: { firstName, lastName, phone, tz?, email? (, active?) }.
// partial: only the fields present are checked (an edit). tz "" removes the
// ID number (value.tz === ""), email "" removes the address.
function validateUser(input, { partial = false } = {}) {
  const src = input && typeof input === "object" ? input : {};
  const has = (key) => !partial || src[key] !== undefined;
  const value = {};

  for (const [key, label] of [["firstName", "שם פרטי"], ["lastName", "שם משפחה"]]) {
    if (!has(key)) continue;
    const name = str(src[key]).trim().replace(/\s+/g, " ");
    if (!name) return bad(key, `חסר ${label}`);
    if (name.length > MAX_NAME) return bad(key, `${label} ארוך מדי (עד ${MAX_NAME} תווים)`);
    value[key] = name;
  }
  if (has("phone")) {
    const phone = normalizePhone(src.phone);
    if (!phone) return bad("phone", "מספר טלפון לא תקין. יש להזין מספר נייד, למשל 050-1234567");
    value.phone = phone;
  }
  if (src.tz !== undefined && src.tz !== null) {
    const typed = str(src.tz).trim();
    if (typed) {
      const tz = validTz(typed);
      if (!tz) return bad("tz", "מספר תעודת זהות לא תקין");
      value.tz = tz;
    } else if (partial) {
      value.tz = "";
    }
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
