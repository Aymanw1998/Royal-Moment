// The business settings (one document): business details, VAT, the hall's base price, the payment
// methods in use, event types, the fixed texts printed on documents and the
// reminder days. normalizeSettings(current, patch) merges a partial change
// into the stored settings and checks every value; free text keeps plain text only.
const crypto = require("crypto");
const sanitizeHtml = require("sanitize-html");

const PAYMENT_METHODS = ["cash", "credit", "transfer", "check", "other"];
const MAX_SHORT = 200;
const MAX_TEXT = 4000;
const MAX_TYPE_NAME = 40;
const MAX_REMINDERS = 5;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const DEFAULT_SETTINGS = Object.freeze({
  business: { name: "", address: "", phone: "", email: "", taxId: "" },
  vat: { rate: 18, included: true },
  hallPrice: 0, // the hall's base price for a new booking, in agorot
  paymentMethods: ["cash", "credit", "transfer", "check"],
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
  documentTexts: { dealTerms: "", paymentTerms: "", cancellationTerms: "", fixedNotes: "" },
  reminders: { daysBefore: [7, 1] },
});

const LABELS = {
  "business.name": "שם העסק", "business.address": "הכתובת", "business.phone": "הטלפון", "business.email": "האימייל", "business.taxId": "מספר העוסק",
  "documentTexts.dealTerms": "תנאי העסקה", "documentTexts.paymentTerms": "תנאי התשלום", "documentTexts.cancellationTerms": "תנאי הביטול", "documentTexts.fixedNotes": "ההערות הקבועות",
};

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

function text(field, value, max) {
  if (typeof value !== "string") throw new Invalid(field, `${LABELS[field]} צריך להיות טקסט`);
  const clean = max === MAX_TEXT ? plainText(value) : plainText(value).replace(/\s+/g, " ");
  if (clean.length > max) throw new Invalid(field, `${LABELS[field]} ארוך מדי (עד ${max} תווים)`);
  return clean;
}

function mergeTexts(section, current, patch, max) {
  const out = { ...DEFAULT_SETTINGS[section], ...(isObject(current) ? current : {}) };
  if (patch === undefined) return out;
  if (!isObject(patch)) throw new Invalid(section, "ערך לא תקין");
  for (const key of Object.keys(DEFAULT_SETTINGS[section])) {
    if (patch[key] !== undefined) out[key] = text(`${section}.${key}`, patch[key], max);
  }
  return out;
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

function paymentMethods(current, patch) {
  if (patch === undefined) return Array.isArray(current) ? current : [...DEFAULT_SETTINGS.paymentMethods];
  if (!Array.isArray(patch) || !patch.every((m) => PAYMENT_METHODS.includes(m))) throw new Invalid("paymentMethods", "אמצעי תשלום לא מוכר");
  if (!patch.length) throw new Invalid("paymentMethods", "יש לבחור לפחות אמצעי תשלום אחד");
  return PAYMENT_METHODS.filter((m) => patch.includes(m));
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
  const message = "ימי התזכורת צריכים להיות מספרים שלמים בין 1 ל-60";
  if (!Array.isArray(days) || !days.every((d) => Number.isInteger(d) && d >= 1 && d <= 60)) throw new Invalid("reminders.daysBefore", message);
  const unique = [...new Set(days)].sort((a, b) => b - a);
  if (unique.length > MAX_REMINDERS) throw new Invalid("reminders.daysBefore", `עד ${MAX_REMINDERS} תזכורות`);
  return { daysBefore: unique };
}

function businessDetails(current, patch) {
  const out = mergeTexts("business", current, patch, MAX_SHORT);
  if (out.email) {
    out.email = out.email.toLowerCase();
    if (!EMAIL.test(out.email)) throw new Invalid("business.email", "כתובת אימייל לא תקינה");
  }
  return out;
}

// -> { ok: true, value } | { ok: false, field, message }
function normalizeSettings(current, patch = {}) {
  const now = isObject(current) ? current : {};
  const change = isObject(patch) ? patch : {};
  try {
    return {
      ok: true,
      value: {
        business: businessDetails(now.business, change.business),
        vat: vat(now.vat, change.vat),
        hallPrice: hallPrice(now.hallPrice, change.hallPrice),
        paymentMethods: paymentMethods(now.paymentMethods, change.paymentMethods),
        eventTypes: eventTypes(now.eventTypes, change.eventTypes),
        documentTexts: mergeTexts("documentTexts", now.documentTexts, change.documentTexts, MAX_TEXT),
        reminders: reminders(now.reminders, change.reminders),
      },
    };
  } catch (err) {
    if (err instanceof Invalid) return { ok: false, field: err.field, message: err.message };
    throw err;
  }
}

module.exports = { DEFAULT_SETTINGS, PAYMENT_METHODS, normalizeSettings };
