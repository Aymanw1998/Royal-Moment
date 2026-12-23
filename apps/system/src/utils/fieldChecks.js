// The checks a form runs before it sends: an Israeli ID number and Israeli
// phone numbers (the server checks the same again). Each returns the message
// to show next to the field, or "" when the value is fine.
import { isValidIsraeliId } from "./israeliId";
import { parseMoney } from "./money";
import { MIN_PASSWORD_LENGTH } from "./passwordChange";
import { todayIL } from "./dates";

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

// Text: required unless optional, and not too long.
export function textError(value, label, { max, optional = false } = {}) {
  const text = String(value ?? "").trim();
  if (!text) return optional ? "" : `יש להזין ${label}`;
  return max && text.length > max ? `עד ${max} תווים (הוזנו ${text.length})` : "";
}

export function emailError(value, { optional = true } = {}) {
  const email = String(value ?? "").trim();
  if (!email) return optional ? "" : "יש להזין כתובת אימייל";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "" : "כתובת האימייל אינה תקינה, למשל name@example.com";
}

export const birthDateError = (value) => (value && value > todayIL() ? "תאריך הלידה לא יכול להיות בעתיד" : "");

export function passwordError(value) {
  const { length } = String(value ?? "");
  if (!length) return "יש להזין סיסמה";
  return length < MIN_PASSWORD_LENGTH ? `הסיסמה צריכה להכיל לפחות ${MIN_PASSWORD_LENGTH} תווים (הוזנו ${length})` : "";
}

// A price typed in shekels. label is masculine ("מחיר", "סכום").
export function priceError(value, label, { positive = false } = {}) {
  const text = String(value ?? "").replace(/[₪\s,\u200e\u200f]/g, "");
  if (!text) return `יש להזין ${label}`;
  const agorot = parseMoney(value);
  if (agorot === null) {
    if (/^[-−]\d/.test(text)) return `${label} לא יכול להיות שלילי`;
    if (Number(text) > 1000000) return "אפשר להזין עד 1,000,000 ₪";
    return `יש להזין ${label} במספרים, למשל 1200 או 45.50`;
  }
  return positive && agorot === 0 ? `${label} צריך להיות גדול מאפס` : "";
}

// A person's details (the same limits as the server): one's own profile, a user, a hall's manager.
export const detailErrors = (v) => ({
  firstName: textError(v.firstName, "שם פרטי", { max: 60 }),
  lastName: textError(v.lastName, "שם משפחה", { max: 60 }),
  phone: mobileError(v.phone, { optional: true }),
  email: emailError(v.email),
  birth_date: birthDateError(v.birth_date),
  gender: textError(v.gender, "מגדר", { max: 40, optional: true }),
  city: textError(v.city, "עיר", { max: 100, optional: true }),
  street: textError(v.street, "רחוב", { max: 150, optional: true }),
});
// A user, in the form's order; a new one has a password too.
export const userErrors = (v, { isNew = false } = {}) => {
  const { email, ...rest } = detailErrors(v);
  return { tz: idError(v.tz), ...rest, email, ...(isNew && { password: passwordError(v.password) }) };
};
