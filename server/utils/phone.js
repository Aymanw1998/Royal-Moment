// Phone numbers and the sign-in identifier.
// A user's phone is an Israeli mobile number, stored as 10 digits "05XXXXXXXX".
const { validTz } = require("./tz");

// "050-123-4567", "+972 50 123 4567", "972501234567" -> "0501234567"; anything else -> "".
function normalizePhone(value) {
  if (typeof value !== "string") return "";
  if (/[^\d\s()+-]/.test(value)) return "";
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("972")) digits = `0${digits.slice(3)}`;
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
