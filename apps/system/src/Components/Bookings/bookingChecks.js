// The checks of the booking forms before sending (the server checks the same
// again). Each returns { fieldName: message | "" } in the page's order.
import { todayIL } from "../../utils/dates";
import { emailError, phoneError, priceError, textError } from "../../utils/fieldChecks";
import { sections } from "./BookingParts";

const ISRAEL_TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const YEARS_AHEAD = 20;
const NOTES = { max: 4000, optional: true };

// The end after the start, and a new date or start time not in the past and
// not too far ahead. An unchanged date and start (previous) are let be.
export function whenErrors({ date, startTime, endTime }, previous, now = new Date()) {
  const out = {
    "event.date": date ? "" : "יש לבחור תאריך",
    "event.startTime": startTime ? "" : "יש לבחור שעת התחלה",
    "event.endTime": !endTime ? "יש לבחור שעת סיום" : startTime && endTime <= startTime ? "שעת הסיום צריכה להיות אחרי שעת ההתחלה" : "",
  };
  if (!date || (previous && previous.date === date && previous.startTime === startTime)) return out;
  const today = todayIL(now);
  if (date < today) out["event.date"] = "תאריך האירוע כבר עבר. יש לבחור היום או תאריך עתידי";
  else if (Number(date.slice(0, 4)) > Number(today.slice(0, 4)) + YEARS_AHEAD) out["event.date"] = `אפשר לקבוע אירוע עד ${YEARS_AHEAD} שנה קדימה`;
  else if (date === today && startTime && startTime <= ISRAEL_TIME.format(now)) out["event.startTime"] = "שעת ההתחלה של היום כבר עברה";
  return out;
}

const percentError = (value, label) => {
  const text = String(value ?? "").trim();
  if (!text) return `יש להזין ${label}`;
  return Number(text) >= 0 && Number(text) <= 100 ? "" : `${label === "שיעור מע״מ" ? "שיעור המע״מ" : "אחוז ההנחה"} צריך להיות בין 0 ל-100`;
};
const quantityError = (value) => {
  const text = String(value ?? "").trim();
  if (!text) return "יש להזין כמות";
  if (!/^\d+$/.test(text) || Number(text) < 1) return "הכמות צריכה להיות מספר שלם, 1 ומעלה";
  return Number(text) > 100000 ? "אפשר להזין כמות עד 100,000" : "";
};
const discountError = ({ discountType, discountValue }) =>
  discountType === "percent" ? percentError(discountValue, "אחוז הנחה") : priceError(discountValue, discountType === "agreed" ? "מחיר מוסכם" : "סכום הנחה");

// draft: the event type is not required. money: false at the address without
// money. mathError: what the money formula refused (an agreed price too high).
export function bookingErrors({ customer, event, pricing, terms, ...lists }, { draft = false, previous, money = true, mathError } = {}) {
  const out = {
    "customer.fullName": textError(customer.fullName, "שם מלא", { max: 200 }),
    "customer.phone": phoneError(customer.phone),
    "customer.phone2": phoneError(customer.phone2, { optional: true }),
    "customer.address": textError(customer.address, "כתובת", { max: 200, optional: true }),
    "customer.email": emailError(customer.email),
    "customer.notes": textError(customer.notes, "הערות", NOTES),
    "event.typeId": draft || event.typeId ? "" : "יש לבחור סוג אירוע",
    ...whenErrors(event, previous),
  };
  for (const kind of Object.keys(sections)) {
    lists[kind].forEach((line, i) => {
      out[`${kind}.${i}.description`] = textError(line.description, "תיאור", { max: 200 });
      out[`${kind}.${i}.quantity`] = quantityError(line.quantity);
      if (money) out[`${kind}.${i}.unitPrice`] = priceError(line.unitPrice, "מחיר");
    });
  }
  if (money) {
    out["pricing.hallPrice"] = priceError(pricing.hallPrice, "מחיר אולם");
    if (pricing.discountType !== "none") out["pricing.discountValue"] = discountError(pricing) || (mathError ? mathError.message : "");
    out["pricing.vatRate"] = percentError(pricing.vatRate, "שיעור מע״מ");
  }
  out["terms.notes"] = textError(terms.notes, "הערות", NOTES);
  return out;
}

export const paymentErrors = (v) => ({
  type: v.type ? "" : "יש לבחור סוג תשלום",
  method: v.method ? "" : "יש לבחור אמצעי תשלום",
  amount: priceError(v.amount, "סכום", { positive: true }),
  paymentDate: v.paymentDate ? "" : "יש לבחור תאריך תשלום",
  reference: textError(v.reference, "אסמכתא", { max: 200, optional: true }),
  notes: textError(v.notes, "הערה", NOTES),
});
export const cancelErrors = (v, money) => ({
  reason: textError(v.reason, "סיבה", NOTES),
  ...(money && { retainedAmount: priceError(v.retainedAmount, "סכום") }),
});
