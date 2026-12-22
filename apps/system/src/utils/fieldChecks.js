// The checks a form runs before it sends: an Israeli ID number and Israeli
// phone numbers (the server checks the same again). Each returns the message
// to show next to the field, or "" when the value is fine.
import { isValidIsraeliId } from "./israeliId";

// Direction marks that numbers copied from Hebrew text carry.
const MARKS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

// "050-123-4567", "+972 50 123 4567", "00972-4-1234567" -> "0501234567" / "041234567"; else "".
export function localPhone(value) {
  const text = String(value ?? "").replace(MARKS, "").trim();
  if (!text || /[^\d\s().+-]/.test(text)) return "";
  let digits = text.replace(/\D/g, "");
  if (digits.startsWith("00972")) digits = digits.slice(2);
  if (digits.startsWith("9720")) digits = digits.slice(3);
  else if (digits.startsWith("972")) digits = `0${digits.slice(3)}`;
  return digits;
}

export function idError(value, { optional = false } = {}) {
  const id = String(value ?? "").trim();
  if (!id) return optional ? "" : "יש להזין מספר תעודת זהות";
  if (!/^\d{5,9}$/.test(id)) return "מספר תעודת הזהות צריך להכיל 5 עד 9 ספרות";
  return isValidIsraeliId(id) ? "" : "מספר תעודת הזהות אינו תקין";
}

// A mobile (users, managers): 05X and 7 more digits.
export function mobileError(value, { optional = false } = {}) {
  if (!String(value ?? "").trim()) return optional ? "" : "יש להזין מספר טלפון";
  return /^05\d{8}$/.test(localPhone(value)) ? "" : "יש להזין מספר נייד ישראלי, למשל 050-1234567";
}

// Any Israeli number (customers, the hall): a mobile, 07X, or a landline 02/03/04/08/09.
export const isIsraeliPhone = (digits) => /^(05\d{8}|07\d{8}|0[23489]\d{7})$/.test(digits);
export function phoneError(value, { optional = false } = {}) {
  if (!String(value ?? "").trim()) return optional ? "" : "יש להזין מספר טלפון";
  return isIsraeliPhone(localPhone(value)) ? "" : "מספר הטלפון אינו תקין, למשל 050-1234567 או 04-1234567";
}
