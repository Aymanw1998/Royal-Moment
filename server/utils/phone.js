// Israeli phone numbers: stored one way, "+972512345678", and shown one way,
// "051-234-5678" (a landline "04-812-3456"). The app shows them by the same
// rule (apps/system/src/utils/phone.js).

// Direction marks that numbers copied from Hebrew text carry (LRM, RLM, embeddings, isolates).
const DIRECTION_MARKS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
// A mobile (05X), 07X, or a landline 02/03/04/08/09.
const LOCAL = /^(05\d{8}|07\d{8}|0[23489]\d{7})$/;

// "051-234-5678", "+972 51 234 5678", "+972 051...", "00972..." -> "0512345678"; not an Israeli number -> "".
function localPhone(value) {
  if (typeof value !== "string") return "";
  const text = value.replace(DIRECTION_MARKS, "");
  if (/[^\d\s().+-]/.test(text)) return "";
  let digits = text.replace(/\D/g, "");
  if (digits.startsWith("00972")) digits = digits.slice(2);
  if (digits.startsWith("9720")) digits = digits.slice(3);
  else if (digits.startsWith("972")) digits = `0${digits.slice(3)}`;
  return LOCAL.test(digits) ? digits : "";
}

// As stored: "+972512345678", or "" when it is not an Israeli number.
function israeliPhone(value) {
  const local = localPhone(value);
  return local && `+972${local.slice(1)}`;
}

// A user's phone: a mobile only.
function normalizePhone(value) {
  const phone = israeliPhone(value);
  return phone.startsWith("+9725") ? phone : "";
}

function showPhone(value) {
  const local = localPhone(value);
  return local ? local.replace(/^(\d+)(\d{3})(\d{4})$/, "$1-$2-$3") : String(value || "");
}

// Does a stored phone hold what was typed in a search, in either form?
function phoneMatches(phone, term) {
  const typed = String(term || "").replace(DIRECTION_MARKS, "").replace(/[\s().+-]/g, "");
  if (!phone || !/^\d+$/.test(typed)) return false;
  return [String(phone).replace(/\D/g, ""), localPhone(phone)].some((digits) => digits.includes(typed));
}

module.exports = { israeliPhone, normalizePhone, showPhone, phoneMatches };
