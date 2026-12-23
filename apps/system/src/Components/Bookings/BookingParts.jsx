import { Link } from "react-router-dom";
import { formatMoney } from "../../utils/money";
import { formatShortDate } from "../../utils/dates";
import { bookingPath } from "../../utils/bookingPath";
import { PhoneInput } from "../UI/TidyInput";
import FieldError from "../UI/FieldError";
import RequiredMark from "../UI/RequiredMark";
import s from "./Bookings.module.css";

export const statuses = { draft: "טיוטה", approved: "מאושרת", completed: "הושלמה", cancelled: "בוטלה" };
export const paid = { unpaid: "טרם שולם", partial: "שולם חלקית", paid: "שולם", refund_due: "נדרש החזר" };
export const types = { deposit: "מקדמה", partial: "חלקי", final: "סופי", refund: "החזר" };
// The methods offered for a new payment, in this order; older payments may
// still show a method no longer offered (oldMethods).
export const methods = { credit: "אשראי", cash: "מזומן", transfer: "העברה בנקאית", bit: "ביט" };
export const oldMethods = { check: "המחאה", other: "אחר" };
export const sections = { foodItems: "תפריט אוכל", tables: "שולחנות", extras: "תוספות" };
export const terms = { notes: "הערות" };
export const discounts = { none: "ללא הנחה", amount: "סכום בש״ח", percent: "אחוזים", agreed: "מחיר מוסכם" };

// A detail shown as in the form, large and not editable.
export function Detail({ label, children }) {
  return <div className={s.field}><span>{label}</span><div className={s.value}>{children === undefined || children === null || children === "" ? "—" : children}</div></div>;
}

// required: marked with a star. error: shown under the field (its id is the name's, see useFormErrors).
export function Field({ label, options, multiline, error, required, ...props }) {
  if (required) props["aria-required"] = true;
  return <label className={s.field}><span>{label}{required && <RequiredMark />}</span>
    {options ? <select {...props}>{Object.entries(options).map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select>
      : multiline ? <textarea rows={3} {...props} /> : props.type === "tel" ? <PhoneInput {...props} /> : <input {...props} />}
    <FieldError id={props.name}>{error}</FieldError>
  </label>;
}
export function Notice({ error, reload }) {
  if (!error) return null;
  const c = error.conflict;
  return <div className={s.error} role="alert">{error.message}
    {c && <Link target="_blank" to={bookingPath(c)}>אירוע {c.bookingNumber} · {c.customerName} · {c.date ? formatShortDate(c.date) : ""} <bdi>{c.startTime}–{c.endTime}</bdi></Link>}
    {error.code === "STALE" && <button type="button" className={s.secondary} onClick={reload}>טעינה מחדש</button>}
  </div>;
}
export function Summary({ summary, compact = false }) {
  const rows = { hallTotal: "אולם", foodTotal: "אוכל", tablesTotal: "שולחנות", extrasTotal: "תוספות", subtotal: "לפני הנחה", discount: "הנחה", beforeVat: "לפני מע״מ", vat: "מע״מ" };
  const totals = { total: "סכום העסקה", paidNet: "שולם נטו", balance: summary.balance < 0 ? "להחזר" : "יתרה לתשלום" };
  return <div className={s.summary} aria-live="polite">
    {!compact && Object.entries(rows).map(([k, text]) => <div key={k}><span>{text}</span><bdi>{formatMoney(summary[k])}</bdi></div>)}
    {Object.entries(totals).map(([k, text]) => <strong key={k}><span>{text}</span><bdi>{formatMoney(k === "balance" ? Math.abs(summary[k]) : summary[k])}</bdi></strong>)}
  </div>;
}
