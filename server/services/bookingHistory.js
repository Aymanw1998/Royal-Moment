// The history of a booking, in words: what changed between two versions of it
// (changesOf), a payment's line (paymentChanges), and what the screen gets
// (historyView: nothing about money at the address without money).
const { showPhone } = require("../utils/phone");

const MAX = 500;
const STATUS = { draft: "טיוטה", pending: "מאושרת", approved: "מאושרת", completed: "הושלמה", cancelled: "בוטלה" };
const DISCOUNT = { none: "ללא", amount: "סכום", percent: "אחוזים", agreed: "מחיר מוסכם" };
const TYPES = { deposit: "מקדמה", partial: "חלקי", final: "סופי", refund: "החזר" };
const METHODS = { credit: "אשראי", cash: "מזומן", transfer: "העברה בנקאית", bit: "ביט", check: "המחאה", other: "אחר" };
const LINES = { foodItems: "תפריט אוכל", tables: "שולחנות", extras: "תוספות" };

const money = (agorot) => {
  const n = Math.round(Number(agorot) || 0);
  return (n / 100).toLocaleString("he-IL", { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 }) + " ₪";
};
const day = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(iso || "") ? iso.slice(0, 10).split("-").reverse().join(".") : "");
const words = (v) => { const s = String(v ?? "").trim(); return s.length > MAX ? s.slice(0, MAX) + "…" : s; };

function discountText(p = {}) {
  const type = p.discountType || "none";
  if (type === "none") return DISCOUNT.none;
  return type === "percent" ? `${Number(p.discountValue) || 0}%` : `${DISCOUNT[type]} ${money(p.discountValue)}`;
}

// label, how it is read from a booking, and whether it is money.
const FIELDS = [
  ["סטטוס", (b) => STATUS[b.status]],
  ["שם הלקוח", (b) => b.customer?.fullName],
  ["טלפון", (b) => showPhone(b.customer?.phone)],
  ["טלפון נוסף", (b) => showPhone(b.customer?.phone2)],
  ["כתובת", (b) => b.customer?.address],
  ["אימייל", (b) => b.customer?.email],
  ["סוג אירוע", (b) => b.event?.typeName],
  ["תאריך", (b) => day(b.event?.date)],
  ["שעת התחלה", (b) => b.event?.startTime],
  ["שעת סיום", (b) => b.event?.endTime],
  ["מחיר אולם", (b) => money(b.pricing?.hallPrice), true],
  ["הנחה", (b) => discountText(b.pricing), true],
  ["מע״מ", (b) => `${Number(b.pricing?.vatRate) || 0}% ${b.pricing?.vatIncluded === false ? "לא כלול" : "כלול"}`, true],
  ["הערות", (b) => b.terms?.notes],
  ["סיבת הביטול", (b) => (b.status === "cancelled" ? b.cancelReason : "")],
  ["סכום שנשאר לעסק", (b) => (b.status === "cancelled" ? money(b.cancellation?.retainedAmount) : ""), true],
];

// The lines by name; a name that comes twice is told apart by its place.
function linesByName(list = []) {
  const seen = new Map(), out = new Map();
  for (const line of list || []) {
    const name = String(line.description || "");
    const n = (seen.get(name) || 0) + 1;
    seen.set(name, n);
    out.set(n > 1 ? `${name} (${n})` : name, line);
  }
  return out;
}
function lineChanges(title, before, after) {
  const was = linesByName(before), is = linesByName(after), out = [];
  for (const name of new Set([...was.keys(), ...is.keys()])) {
    const a = was.get(name), b = is.get(name);
    const label = words(`${title}: ${name}`);
    if (a?.quantity !== b?.quantity) out.push({ label, from: a ? `כמות ${a.quantity}` : "", to: b ? `כמות ${b.quantity}` : "הוסר" });
    if (a && b && a.unitPrice !== b.unitPrice) out.push({ label: `${label} · מחיר ליחידה`, from: money(a.unitPrice), to: money(b.unitPrice), money: true });
  }
  return out;
}

function changesOf(before, after) {
  const out = [];
  for (const [label, read, isMoney] of FIELDS) {
    const from = words(read(before)), to = words(read(after));
    if (from !== to) out.push({ label, from, to, ...(isMoney && { money: true }) });
  }
  for (const [kind, title] of Object.entries(LINES)) out.push(...lineChanges(title, before[kind], after[kind]));
  if (before.signature?.signedAt && !after.signature?.signedAt) out.push({ label: "חתימת הלקוח", from: "נחתם", to: "בוטלה, כי פרטי ההזמנה השתנו" });
  return out;
}

const paymentText = (p) => (p ? [`${TYPES[p.type] || p.type} ${money(p.amount)}`, METHODS[p.method] || p.method, day(p.paymentDate), p.reference, p.notes].filter(Boolean).join(" · ") : "");
// before: none for a new payment; after: none for a deleted one.
const paymentChanges = (before, after) => [{ label: `תשלום ${(after || before).paymentNumber}`, from: words(paymentText(before)), to: after ? words(paymentText(after)) : "נמחק", money: true }];

function historyView(rows, { hideMoney = false } = {}) {
  return rows.flatMap((row) => {
    const all = row.changes || [];
    const shown = hideMoney ? all.filter((c) => !c.money) : all;
    // An entry that was only about money is not mentioned at all there.
    if (hideMoney && all.length && !shown.length) return [];
    return [{ id: String(row._id), at: row.at, action: row.action, by: row.by || "", changes: shown.map(({ label, from, to }) => ({ label, from: from || "", to: to || "" })) }];
  });
}

module.exports = { changesOf, paymentChanges, historyView };
