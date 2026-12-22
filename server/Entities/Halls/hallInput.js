// A hall's details as the forms send them -> { ok, value } | { ok:false, status, code, field, message }.
// A hall's phone may be a landline too: 9 or 10 digits from 0 ("04-1234567", "050-1234567", "+972 4 123 4567").
function hallPhone(value) {
  const text = value.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");
  if (/[^\d\s().+-]/.test(text)) return "";
  let digits = text.replace(/\D/g, "");
  if (digits.startsWith("00972")) digits = digits.slice(2);
  if (digits.startsWith("972")) digits = `0${digits.slice(3).replace(/^0/, "")}`;
  return /^0\d{8,9}$/.test(digits) ? digits : "";
}

const bad = (field, message) => ({ ok: false, status: 400, code: "INVALID", field, message });
const text = (v) => (typeof v === "string" ? v.trim() : "");

function hallName(value) {
  const name = text(value);
  return name && name.length <= 80 ? name : null;
}

// partial: only the fields sent (the details form sends them all).
function validateHall(body = {}, { partial = false } = {}) {
  const value = {};
  if (!partial || body.name !== undefined) {
    const name = hallName(body.name);
    if (!name) return bad("name", "יש להזין שם אולם (עד 80 תווים)");
    value.name = name;
  }
  if (body.address !== undefined) {
    const address = text(body.address);
    if (address.length > 200) return bad("address", "הכתובת ארוכה מדי (עד 200 תווים)");
    value.address = address;
  }
  if (body.phone !== undefined) {
    const raw = text(body.phone);
    const phone = raw ? hallPhone(raw) : "";
    if (raw && !phone) return bad("phone", "מספר הטלפון אינו תקין");
    value.phone = phone || "";
  }
  if (body.businessNumber !== undefined) {
    const number = text(body.businessNumber);
    if (!/^\d{0,9}$/.test(number)) return bad("businessNumber", "מספר העוסק צריך להכיל עד 9 ספרות");
    value.businessNumber = number;
  }
  return { ok: true, value };
}

// The hall as its own screens see it (never the file itself).
const hallView = (hall) => ({
  id: String(hall._id),
  name: String(hall.name || ""),
  address: String(hall.address || ""),
  phone: String(hall.phone || ""),
  businessNumber: String(hall.businessNumber || ""),
  hasLogo: Boolean(hall.logoExt),
  logoVersion: Number(hall.logoVersion || 0),
  active: hall.active === true,
});

module.exports = { validateHall, hallName, hallView };
