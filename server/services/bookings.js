// Bookings (spec §7 stage 4): input rules, overlap, status rules, the
// computed fields, and the job that completes finished events.
const { computeBooking, paidOf, paymentStatusOf, DISCOUNT_TYPES } = require("../../shared/bookingMath");
const { israelNow, addDays, eventStart, eventEnd, stamp } = require("../utils/israelTime");

// "pending" is no longer a status: old ones still hold their time until the
// completion job turns them into approved (they are shown approved meanwhile).
const TAKES_TIME = ["draft", "pending", "approved"];
const STATUSES = ["draft", "approved", "completed", "cancelled"];
const LINE_KINDS = ["foodItems", "tables", "extras"];
const MAX_LINES = 200;
const MAX_SHORT = 200;
const MAX_TEXT = 4000;
const MAX_PRICE = 100000000;
const MAX_QTY = 100000;

class Invalid extends Error {
  constructor(field, message) { super(message); this.field = field; }
}

// Free text as typed (no HTML escaping), without control characters.
function text(field, value, { max = MAX_SHORT, label, required = false } = {}) {
  if (value === undefined || value === null) value = "";
  if (typeof value !== "string") throw new Invalid(field, `${label} צריך להיות טקסט`);
  const clean = value.replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
  const flat = max === MAX_TEXT ? clean : clean.replace(/\s+/g, " ");
  if (required && !flat) throw new Invalid(field, `יש להזין ${label}`);
  if (flat.length > max) throw new Invalid(field, `${label} ארוך מדי (עד ${max} תווים)`);
  return flat;
}

// A customer's phone: an Israeli number - a mobile (05X), 07X or a landline
// (02/03/04/08/09) - written any usual way ("050-123-4567", "+972 4 812 3456",
// "00972..."); stored as its local digits.
const DIRECTION_MARKS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
function phone(field, value, { required, label }) {
  const text = String(value ?? "").replace(DIRECTION_MARKS, "").trim();
  if (!text) { if (required) throw new Invalid(field, `יש להזין ${label}`); return ""; }
  let digits = /[^\d\s().+-]/.test(text) ? "" : text.replace(/\D/g, "");
  if (digits.startsWith("00972")) digits = digits.slice(2);
  if (digits.startsWith("9720")) digits = digits.slice(3);
  else if (digits.startsWith("972")) digits = `0${digits.slice(3)}`;
  if (!/^(05\d{8}|07\d{8}|0[23489]\d{7})$/.test(digits)) throw new Invalid(field, `${label} לא תקין, למשל 050-1234567 או 04-1234567`);
  return digits;
}

const isDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const isTime = (v) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const intIn = (v, min, max) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

function lines(kind, list) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) throw new Invalid(kind, "רשימת הפריטים לא תקינה");
  if (list.length > MAX_LINES) throw new Invalid(kind, `עד ${MAX_LINES} שורות`);
  return list.map((l, i) => {
    const at = `${kind}.${i}`;
    const line = l && typeof l === "object" ? l : {};
    const out = { description: text(`${at}.description`, line.description, { label: "תיאור", required: true }) };
    if (!intIn(line.quantity, 1, MAX_QTY)) throw new Invalid(`${at}.quantity`, "הכמות צריכה להיות מספר שלם, 1 ומעלה");
    if (!intIn(line.unitPrice, 0, MAX_PRICE)) throw new Invalid(`${at}.unitPrice`, "המחיר ליחידה לא תקין");
    out.quantity = line.quantity;
    out.unitPrice = line.unitPrice;
    if (typeof line.catalogId === "string" && /^[0-9a-f]{24}$/i.test(line.catalogId)) out.catalogId = line.catalogId;
    return out;
  });
}

function pricingOf(input, settings) {
  const p = input && typeof input === "object" ? input : {};
  const discountType = DISCOUNT_TYPES.includes(p.discountType) ? p.discountType : "none";
  let discountValue = 0;
  if (discountType !== "none") {
    discountValue = Number(p.discountValue);
    const ok = discountType === "percent" ? Number.isFinite(discountValue) && discountValue >= 0 && discountValue <= 100 : intIn(discountValue, 0, MAX_PRICE);
    if (!ok) throw new Invalid("pricing.discountValue", discountType === "percent" ? "אחוז ההנחה צריך להיות בין 0 ל-100" : "סכום ההנחה לא תקין");
    if (discountType === "percent") discountValue = Math.round(discountValue * 100) / 100;
  }
  const vatIncluded = typeof p.vatIncluded === "boolean" ? p.vatIncluded : settings.vat?.included !== false;
  const vatRate = p.vatRate === undefined || p.vatRate === null || p.vatRate === "" ? Number(settings.vat?.rate ?? 18) : Number(p.vatRate);
  if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100) throw new Invalid("pricing.vatRate", "שיעור המע״מ צריך להיות בין 0 ל-100");
  // The hall's base price: as sent, else the settings' price for a new booking.
  const hallPrice = p.hallPrice === undefined || p.hallPrice === null || p.hallPrice === "" ? Number(settings.hallPrice) || 0 : p.hallPrice;
  if (!intIn(hallPrice, 0, MAX_PRICE)) throw new Invalid("pricing.hallPrice", "מחיר האולם לא תקין");
  return { hallPrice, discountType, discountValue, vatIncluded, vatRate };
}

const YEARS_AHEAD = 20;

// A new date or start time must not have passed (Israel time) and must be at most
// 20 years ahead; the end comes after the start on the same day. An unchanged date
// and start (editing an old event) are not checked against the clock.
function checkWhen(e, now, previous) {
  if (e.endTime <= e.startTime) throw new Invalid("event.endTime", "שעת הסיום צריכה להיות אחרי שעת ההתחלה");
  if (!now || (previous && previous.date === e.date && previous.startTime === e.startTime)) return;
  const today = israelNow(now);
  if (e.date < today.date) throw new Invalid("event.date", "תאריך האירוע כבר עבר. יש לבחור היום או תאריך עתידי");
  if (e.date === today.date && e.startTime <= today.time) throw new Invalid("event.startTime", "שעת ההתחלה של היום כבר עברה");
  if (Number(e.date.slice(0, 4)) > Number(today.date.slice(0, 4)) + YEARS_AHEAD) throw new Invalid("event.date", `אפשר לקבוע אירוע עד ${YEARS_AHEAD} שנה קדימה`);
}

// The booking a form sends, checked. draft: only name, phone, date and times
// are required. now: the clock for new dates (previous: the stored event, whose
// unchanged date is not checked). Returns { ok, value } | { ok:false, field, message }.
function normalizeBooking(body = {}, { draft = false, settings = {}, now = null, previous = null } = {}) {
  try {
    const c = body.customer && typeof body.customer === "object" ? body.customer : {};
    const e = body.event && typeof body.event === "object" ? body.event : {};
    const customer = {
      fullName: text("customer.fullName", c.fullName, { label: "שם מלא", required: true }),
      phone: phone("customer.phone", c.phone, { required: true, label: "מספר טלפון" }),
      phone2: phone("customer.phone2", c.phone2, { required: false, label: "הטלפון הנוסף" }),
      address: text("customer.address", c.address, { label: "הכתובת" }),
      email: text("customer.email", c.email, { label: "האימייל" }),
      notes: text("customer.notes", c.notes, { label: "ההערות", max: MAX_TEXT }),
    };
    if (customer.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) throw new Invalid("customer.email", "האימייל לא תקין");

    const type = (settings.eventTypes || []).find((t) => t.id === e.typeId);
    if (!type && (e.typeId || !draft)) throw new Invalid("event.typeId", "יש לבחור סוג אירוע");
    if (!isDate(e.date)) throw new Invalid("event.date", "יש להזין תאריך תקין");
    if (!isTime(e.startTime)) throw new Invalid("event.startTime", "יש להזין שעת התחלה תקינה");
    if (!isTime(e.endTime)) throw new Invalid("event.endTime", "יש להזין שעת סיום תקינה");
    checkWhen(e, now, previous);
    const event = {
      typeId: type ? type.id : "", typeName: type ? type.name : "",
      date: e.date, startTime: e.startTime, endTime: e.endTime,
    };

    const value = { customer, event, pricing: pricingOf(body.pricing, settings) };
    for (const kind of LINE_KINDS) value[kind] = lines(kind, body[kind]);
    const t = body.terms && typeof body.terms === "object" ? body.terms : null;
    if (t) {
      value.terms = {};
      for (const [k, label] of [["notes", "ההערות"], ["dealTerms", "תנאי העסקה"], ["paymentTerms", "תנאי התשלום"], ["cancellationTerms", "תנאי הביטול"]]) {
        value.terms[k] = text(`terms.${k}`, t[k], { label, max: MAX_TEXT });
      }
    }
    computeBooking({ ...value, payments: [] }); // the agreed price and percent checks
    return { ok: true, value };
  } catch (err) {
    if (err.field) return { ok: false, field: err.field, message: err.message };
    throw err;
  }
}

// [start, end) as "YYYY-MM-DD HH:mm"; overlap when each starts before the other ends.
const span = (event) => [stamp(eventStart(event)), stamp(eventEnd(event))];
function overlaps(a, b) {
  const [aStart, aEnd] = span(a);
  const [bStart, bEnd] = span(b);
  return aStart < bEnd && bStart < aEnd;
}
// The days an event touches (both for one that ends after midnight).
const daysOf = (event) => [...new Set([event.date, eventEnd(event).date])];
// The days whose bookings could overlap it: one day either side.
const neighbourDays = (event) => [addDays(event.date, -1), event.date, addDays(event.date, 1)];

function canTransition(from, to) {
  if (!STATUSES.includes(to) || to === "completed" || from === to) return false;
  if (TAKES_TIME.includes(from)) return true; // to another of them or to cancelled
  if (from === "cancelled") return TAKES_TIME.includes(to);
  return false;
}

// Changing these is refused once a booking is completed or cancelled.
// What the customer signs: when it changes, an on-screen signature no longer stands.
const signedView = (b) => JSON.stringify([
  [b.customer?.fullName, b.customer?.phone, b.customer?.phone2 || ""],
  [b.event?.typeName, b.event?.date, b.event?.startTime, b.event?.endTime],
  LINE_KINDS.map((k) => (b[k] || []).map((l) => [l.description, l.quantity, l.unitPrice])),
  [b.pricing?.hallPrice || 0, b.pricing?.discountType, b.pricing?.discountValue || 0, b.pricing?.vatIncluded, b.pricing?.vatRate],
  b.terms?.notes || "",
]);
const lockedView = (b) => JSON.stringify({
  lines: LINE_KINDS.map((k) => (b[k] || []).map((l) => [l.description, l.quantity, l.unitPrice])),
  pricing: [b.pricing?.discountType, b.pricing?.discountValue, b.pricing?.vatIncluded, b.pricing?.vatRate],
  when: [b.event?.date, b.event?.startTime, b.event?.endTime],
});

const hasEnded = (event, now) => {
  if (!event?.date || !event.startTime || !event.endTime) return false;
  const here = israelNow(now);
  return stamp(eventEnd(event)) <= `${here.date} ${here.time}`;
};

// A stored booking with paid, balance and payment status read from its recorded
// payments now, so they are never older than the payments (the price is as last saved).
function withPayments(doc, rows) {
  const total = Number(doc.summary?.total) || 0;
  const paid = paidOf(rows);
  const summary = { ...doc.summary, ...paid, total, balance: total - paid.paidNet };
  return { ...doc, summary, paymentStatus: paymentStatusOf(paid.paidNet, total) };
}

// The stored booking with its computed fields, as the screens get it.
function withTotals(doc, payments) {
  const result = computeBooking({ ...doc, payments });
  return { ...doc, ...result.lines, summary: result.summary, paymentStatus: result.paymentStatus };
}

function toClient(doc, now = new Date()) {
  if (!doc) return null;
  const { _id, requestId, ...rest } = doc; // eslint-disable-line no-unused-vars
  if (!rest.cancellation) { delete rest.cancellation; delete rest.cancelReason; delete rest.cancelledAt; }
  // The signature image stays on the server (it goes into the document only).
  if (rest.signature?.signedAt) {
    const { image, method = image ? "screen" : "manual", date, signerName, signedAt, signedBy = "" } = rest.signature;
    rest.signature = { method, date: date || israelNow(new Date(signedAt)).date, ...(signerName ? { signerName } : {}), signedAt, signedBy };
  }
  else delete rest.signature;
  const status = doc.status === "pending" ? "approved" : doc.status;
  return { id: String(_id), ...rest, status, pastDate: status === "draft" && hasEnded(doc.event, now) };
}

// The job: approved bookings whose end passed become completed. Nothing else.
async function completeFinished({ model, now = () => new Date(), holderOf = async () => null, notify = () => {} }) {
  let done = 0;
  for (const b of await model.list()) {
    // A pending one (no longer a status) becomes approved, or completed if it has ended.
    const ended = hasEnded(b.event, now());
    if (!(b.status === "pending" || (b.status === "approved" && ended))) continue;
    // The lock key and the live change are those of the event's own hall.
    const hall = b.hallId ? String(b.hallId) : "";
    if (await holderOf(`${hall ? hall + ":" : ""}booking:${b._id}`, null)) continue; // someone is editing it: next run
    const saved = await model.replace(b._id, b, { ...(ended ? { status: "completed", completedAt: now() } : { status: "approved" }), updatedAt: new Date(Math.max(now().getTime(), new Date(b.updatedAt || 0).getTime() + 1)) });
    if (saved) { done += 1; try { notify("booking", String(b._id), hall); } catch { /* best effort */ } }
  }
  return done;
}

module.exports = {
  withPayments,
  normalizeBooking, overlaps, daysOf, neighbourDays, canTransition, lockedView, signedView, hasEnded, withTotals, toClient, completeFinished,
  TAKES_TIME, STATUSES, LINE_KINDS, isDate,
};
