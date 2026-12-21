// Phone numbers and the sign-in identifier.
// A user's phone is an Israeli mobile number, stored as 10 digits "05XXXXXXXX".
const { validTz } = require("./tz");

// Direction marks that numbers copied from Hebrew text carry (LRM, RLM, embeddings, isolates).
const DIRECTION_MARKS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

// "050-123-4567", "+972 50 123 4567", "+972 050-123-4567", "00972501234567",
// "050.123.4567" -> "0501234567"; anything else -> "".
function normalizePhone(value) {
  if (typeof value !== "string") return "";
  const text = value.replace(DIRECTION_MARKS, "");
  if (/[^\d\s().+-]/.test(text)) return "";
  let digits = text.replace(/\D/g, "");
  if (digits.startsWith("00972")) digits = digits.slice(2);
  if (digits.startsWith("9720")) digits = digits.slice(3);
  else if (digits.startsWith("972")) digits = `0${digits.slice(3)}`;
  return /^05\d{8}$/.test(digits) ? digits : "";
}

// The single "phone or ID number" field: a mobile number is a phone, a valid
// ID number (check digit) is an ID; anything else is neither.
function classifyIdentifier(value) {
  const phone = normalizePhone(value);
  if (phone) return { phone };
  if (typeof value !== "string") return null;
  const tz = validTz(value);
  return tz ? { tz } : null;
}

module.exports = { normalizePhone, classifyIdentifier };
