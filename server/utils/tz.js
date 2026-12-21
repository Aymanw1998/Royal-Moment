const { isValidIsraeliId } = require("./israeliId");

// An ID number as typed ("12345678-2", "00018") -> its 9 stored digits, or ""
// when it is not 5-9 digits. Every lookup and every write goes through this.
function normalizeTz(value) {
  const raw = String(value ?? "").trim();
  if (!/^[\d\s-]+$/.test(raw)) return "";
  const digits = raw.replace(/\D/g, "");
  return /^\d{5,9}$/.test(digits) ? digits.padStart(9, "0") : "";
}

const validTz = (value) => {
  const tz = normalizeTz(value);
  return tz && isValidIsraeliId(tz) ? tz : "";
};

module.exports = { normalizeTz, validTz };
