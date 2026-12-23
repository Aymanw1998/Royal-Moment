// Israeli phone numbers. The server stores them as "+972512345678"; they are
// shown and edited as "051-234-5678" (a landline "04-812-3456"), by the same
// rule as server/utils/phone.js.

// Direction marks that numbers copied from Hebrew text carry.
const MARKS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

// "051-234-5678", "+972 51 234 5678", "00972-4-1234567" -> "0512345678" / "041234567"; other text -> "".
export function localPhone(value) {
  const text = String(value ?? "").replace(MARKS, "").trim();
  if (!text || /[^\d\s().+-]/.test(text)) return "";
  let digits = text.replace(/\D/g, "");
  if (digits.startsWith("00972")) digits = digits.slice(2);
  if (digits.startsWith("9720")) digits = digits.slice(3);
  else if (digits.startsWith("972")) digits = `0${digits.slice(3)}`;
  return digits;
}

// Any Israeli number: a mobile, 07X, or a landline 02/03/04/08/09.
export const isIsraeliPhone = (digits) => /^(05\d{8}|07\d{8}|0[23489]\d{7})$/.test(digits);

// What is not an Israeli number is shown as it is.
export function showPhone(value) {
  const digits = localPhone(value);
  return isIsraeliPhone(digits) ? digits.replace(/^(\d+)(\d{3})(\d{4})$/, "$1-$2-$3") : String(value ?? "");
}

// The forms a phone may be searched by.
export function phoneSearch(value) {
  if (!value) return [];
  const digits = localPhone(value);
  return [String(value), showPhone(value), digits, `${digits.slice(0, -7)}-${digits.slice(-7)}`];
}
