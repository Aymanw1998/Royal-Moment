// The business settings (one document): VAT, the hall's base price, the payment
// methods (fixed: all of them), event types and the reminder days (from a fixed
// list). normalizeSettings(current, patch) merges a partial change into the
// stored settings and checks every value; names keep plain text only.
const crypto = require("crypto");
const sanitizeHtml = require("sanitize-html");

const PAYMENT_METHODS = ["credit", "cash", "transfer", "bit"];
// Methods no longer offered: a payment already recorded with one keeps it.
const OLD_PAYMENT_METHODS = ["check", "other"];
const REMINDER_DAYS = [30, 14, 7, 3, 1];
const MAX_TYPE_NAME = 40;

const DEFAULT_SETTINGS = Object.freeze({
  vat: { rate: 18, included: true },
  hallPrice: 0, // the hall's base price for a new booking, in agorot
  paymentMethods: PAYMENT_METHODS,
  eventTypes: [
    { id: "wedding", name: "חתונה" },
    { id: "engagement", name: "אירוסין" },
    { id: "henna", name: "חינה" },
    { id: "birthday", name: "יום הולדת" },
    { id: "brit", name: "ברית" },
    { id: "family", name: "אירוע משפחתי" },
    { id: "business", name: "אירוע עסקי" },
    { id: "other", name: "אחר" },
  ],
  reminders: { daysBefore: [7, 1] },
});

class Invalid extends Error {
  constructor(field, message) { super(message); this.field = field; }
}

const clone = (value) => JSON.parse(JSON.stringify(value));
const isObject = (value) => value && typeof value === "object" && !Array.isArray(value);
const decode = (text) => text
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&");

// Plain text only. Text may arrive already escaped (the request cleaner), so it
// is read back first; scripts and styles go with their content.
function plainText(value) {
  const typed = decode(String(value).replace(/\r\n/g, "\n"));
  return decode(sanitizeHtml(typed, { allowedTags: [], allowedAttributes: {} })).replace(/[ \t]+\n/g, "\n").replace(/ {2,}/g, " ").trim();
}

function vat(current, patch) {
  const out = { ...DEFAULT_SETTINGS.vat, ...(isObject(current) ? current : {}) };
  if (patch === undefined) return out;
  if (!isObject(patch)) throw new Invalid("vat", "ערך לא תקין");
  if (patch.rate !== undefined) {
    const rate = patch.rate;
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0 || rate > 100) throw new Invalid("vat.rate", "שיעור המע\"מ צריך להיות מספר בין 0 ל-100");
    out.rate = Math.round(rate * 100) / 100;
  }
  if (patch.included !== undefined) {
    if (typeof patch.included !== "boolean") throw new Invalid("vat.included", "ערך לא תקין");
    out.included = patch.included;
  }
  return out;
}

function hallPrice(current, patch) {
  if (patch === undefined) return Number.isInteger(current) ? current : DEFAULT_SETTINGS.hallPrice;
  if (!Number.isInteger(patch) || patch < 0 || patch > 100000000) throw new Invalid("hallPrice", "מחיר האולם צריך להיות סכום בין 0 ל-1,000,000 ₪");
  return patch;
}

const newTypeId = () => `t-${crypto.randomBytes(5).toString("hex")}`;

function eventTypes(current, patch) {
  if (patch === undefined) return Array.isArray(current) ? current : clone(DEFAULT_SETTINGS.eventTypes);
  if (!Array.isArray(patch) || !patch.length) throw new Invalid("eventTypes", "יש להגדיר לפחות סוג אירוע אחד");
  const seen = new Set();
  return patch.map((type) => {
    const name = typeof type?.name === "string" ? plainText(type.name).replace(/\s+/g, " ") : "";
    if (!name) throw new Invalid("eventTypes", "לכל סוג אירוע צריך שם");
    if (name.length > MAX_TYPE_NAME) throw new Invalid("eventTypes", `שם סוג אירוע ארוך מדי (עד ${MAX_TYPE_NAME} תווים)`);
    if (seen.has(name)) throw new Invalid("eventTypes", `סוג האירוע "${name}" מופיע פעמיים`);
    seen.add(name);
    const id = typeof type.id === "string" && /^[a-z0-9-]{1,40}$/.test(type.id) ? type.id : newTypeId();
    return { id, name };
  });
}

function reminders(current, patch) {
  const out = { ...DEFAULT_SETTINGS.reminders, ...(isObject(current) ? current : {}) };
  if (patch === undefined) return out;
  const days = patch?.daysBefore;
  if (!Array.isArray(days) || !days.every((d) => REMINDER_DAYS.includes(d))) {
    throw new Invalid("reminders.daysBefore", "יש לבחור ימי תזכורת מהרשימה");
  }
  return { daysBefore: REMINDER_DAYS.filter((d) => days.includes(d)) };
}

// -> { ok: true, value } | { ok: false, field, message }
function normalizeSettings(current, patch = {}) {
  const now = isObject(current) ? current : {};
  const change = isObject(patch) ? patch : {};
  try {
    return {
      ok: true,
      value: {
        vat: vat(now.vat, change.vat),
        hallPrice: hallPrice(now.hallPrice, change.hallPrice),
        paymentMethods: [...PAYMENT_METHODS],
        eventTypes: eventTypes(now.eventTypes, change.eventTypes),
        reminders: reminders(now.reminders, change.reminders),
      },
    };
  } catch (err) {
    if (err instanceof Invalid) return { ok: false, field: err.field, message: err.message };
    throw err;
  }
}

module.exports = { DEFAULT_SETTINGS, PAYMENT_METHODS, OLD_PAYMENT_METHODS, normalizeSettings };
