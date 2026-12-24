// The event's document for the customer to sign: the logo at the top, then
// everything in one table, to the eye (design A inside C, chosen by the owner 2026-12-22; colours: style 2,
// minimal - lines across only, a gold bar beside each part's heading):
// all text pure black, headings bold; a heading row with a gold bar per part,
// each list of items with its own total, the hall's price a row of the summary, and the
// signature and date in a table of their own, at the bottom of the last page
// (the PDF worker sizes data-pin-spacer for that, down to the 16mm bottom
// margin of @page; data-pin-mark is the link it finds the table's end by), never
// alone there: the payments and notes (data-pin-with) move along. Not signed in the
// system: empty cells (and fields to sign in the PDF itself); signed by hand on
// the printed copy: says so, with its date; signed on screen: the signature and
// its date. Every value is
// escaped; the page has no scripts and loads nothing but inline images and fonts.
const fs = require("node:fs");
const path = require("node:path");
const { computeBooking } = require("../../shared/bookingMath");
const { showPhone } = require("../utils/phone");
const { SIGNATURE_MARK } = require("./signatureFields");

const TYPES = { deposit: "מקדמה", partial: "חלקי", final: "סופי", refund: "החזר" };
const METHODS = { credit: "אשראי", cash: "מזומן", transfer: "העברה בנקאית", bit: "ביט", check: "המחאה", other: "אחר" };

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (agorot) => {
  const n = Math.round(Number(agorot) || 0);
  return (n / 100).toLocaleString("he-IL", { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 }) + " ₪";
};
const day = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(iso || "") ? iso.slice(0, 10).split("-").reverse().join(".") : "");
const israel = (date) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(date)).map((x) => [x.type, x.value]));
  return { date: `${p.day}.${p.month}.${p.year}`, time: `${p.hour}:${p.minute}` };
};

const FONT_DIR = path.join(__dirname, "..", "assets", "fonts");
let fonts;
function fontFaces() {
  if (fonts !== undefined) return fonts;
  try {
    fonts = [400, 700].flatMap((w) => ["hebrew", "latin"].map((s) => {
      const data = fs.readFileSync(path.join(FONT_DIR, `heebo-${s}-${w}-normal.woff2`)).toString("base64");
      return `@font-face{font-family:Heebo;font-weight:${w};src:url(data:font/woff2;base64,${data}) format("woff2")}`;
    })).join("");
  } catch { fonts = ""; }
  return fonts;
}

const CSS = `@page{size:A4;margin:14mm 12mm 16mm}
*{box-sizing:border-box}body{margin:0;font-family:Heebo,Arial,sans-serif;color:#000;font-size:11.5pt;line-height:1.45;direction:rtl}
.head{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #D5B36D;padding-bottom:8px;margin-bottom:12px}
.logo{height:72px}.head .hall{flex:1;margin:0 12px;font-size:11pt}.head .meta{text-align:left;font-size:11pt}.head h1{margin:0;font-size:18pt;font-weight:700}
table{width:100%;border-collapse:collapse;table-layout:fixed}tr{break-inside:avoid}
th,td{border:0;border-bottom:1px solid #EFE6D8;padding:4px 8px;text-align:right;font-weight:400;vertical-align:top;overflow-wrap:anywhere}
th{background:#fff;font-weight:700;font-size:11pt}.band td{background:#FAF6EF;font-weight:700;border-bottom:0;border-right:4px solid #D5B36D;break-after:avoid}.sub td{font-weight:700}
.n{text-align:left;white-space:nowrap;direction:ltr}.v{direction:ltr;text-align:right}.total td{font-weight:700;font-size:14pt;border-top:2px solid #000}
.notes{white-space:pre-wrap}.sign{margin-top:12px}.sign th,.sign td{border:1px solid #E6D9C5;height:64px;vertical-align:middle}
.sign td{text-align:center;vertical-align:middle}.sign .date{font-weight:700;font-size:14pt}.by{display:block;font-weight:400;font-size:10pt}
.signature{max-height:60px;max-width:100%;display:block;margin:0 auto}
.field{display:block;color:transparent;text-decoration:none;height:56px}.pin{display:block;height:1px;font-size:1px;line-height:1px;color:transparent;text-decoration:none}`;

// Every row has 4 columns; a part starts with a gold heading row.
const band = (title) => `<tr class="band"><td colspan="4">${title}</td></tr>`;
const ITEM_HEAD = `<tr><th>פריט</th><th class="n">כמות</th><th class="n">מחיר</th><th class="n">סה"כ</th></tr>`;
function lineRows(title, lines) {
  if (!lines.length) return "";
  const rows = lines.map((l) => `<tr><td>${esc(l.description)}</td><td class="n">${l.quantity}</td><td class="n">${money(l.unitPrice)}</td><td class="n">${money(l.lineTotal)}</td></tr>`).join("");
  const sum = lines.reduce((s, l) => s + l.lineTotal, 0);
  return `${band(title)}${ITEM_HEAD}${rows}<tr class="sub"><td colspan="3">סה"כ ${title}</td><td class="n">${money(sum)}</td></tr>`;
}

// The hall's name and details, beside the logo.
function hallBlock(hall) {
  if (!hall?.name) return "";
  const details = [hall.address, showPhone(hall.phone), hall.businessNumber ? `ע.מ. ${hall.businessNumber}` : ""].filter(Boolean).map(esc).join(" · ");
  return `<div class="hall"><strong>${esc(hall.name)}</strong>${details ? `<br>${details}` : ""}</div>`;
}

// booking: as stored; payments: its payments; logo: a data: URL (png or jpeg);
// hall: the hall's details for the header ({ name, address, phone, businessNumber }).
function documentHtml(booking, payments = [], { logo = "", now = new Date(), hall = null } = {}) {
  const b = booking || {};
  const c = b.customer || {}, e = b.event || {}, p = b.pricing || {};
  const { lines, summary: s } = computeBooking({ ...b, payments });
  const made = israel(now);
  const phones = [c.phone, c.phone2].filter(Boolean).map(showPhone).join(" / ");
  const discount = s.discount ? `<tr><td colspan="3">הנחה</td><td class="n">-${money(s.discount)}</td></tr>` : "";
  const vat = p.vatIncluded !== false ? `מע"מ ${esc(p.vatRate || 0)}% (כלול)` : `מע"מ ${esc(p.vatRate || 0)}%`;
  const paid = [...payments].sort((a, z) => (a.paymentNumber || 0) - (z.paymentNumber || 0))
    .map((x) => `<tr><td>${esc(TYPES[x.type] || x.type)} · ${esc(METHODS[x.method] || x.method)}</td><td>${day(x.paymentDate)}</td><td>${esc(x.reference)}</td><td class="n">${x.type === "refund" ? "-" : ""}${money(x.amount)}</td></tr>`).join("");
  // Signed in the system: on screen (the image) or by hand on paper, with its date.
  const sig = b.signature?.signedAt ? b.signature : null;
  const signed = sig ? (sig.date ? day(sig.date) : israel(sig.signedAt).date) : null;
  const onScreen = Boolean(sig?.image) && sig.method !== "manual";
  const by = onScreen ? `<span class="by">נחתם במסך${sig.signerName ? " על ידי " + esc(sig.signerName) : ""}</span>` : "";
  const signCell = onScreen ? `<img class="signature" src="${esc(sig.image)}" alt="">`
    : sig ? "נחתם ידנית על מסמך מודפס"
    : `<a class="field" href="${SIGNATURE_MARK}">&#8203;</a>`;
  return `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>אירוע ${esc(b.bookingNumber)}</title>
<style>${fontFaces()}${CSS}</style></head><body data-bottom-mm="16">
<div class="head">${logo ? `<img class="logo" src="${esc(logo)}" alt="${esc(hall?.name || "")}">` : ""}${hallBlock(hall)}
<div class="meta"><h1>הזמנת אירוע ${esc(b.bookingNumber)}</h1>הופק ${made.date}</div></div>
<table>
${band("פרטי לקוח ואירוע")}
<tr><th>לקוח</th><td>${esc(c.fullName)}</td><th>טלפון</th><td class="v">${esc(phones)}</td></tr>
<tr><th>סוג אירוע</th><td>${esc(e.typeName)}</td><th>תאריך</th><td>${day(e.date)}</td></tr>
<tr><th>שעת התחלה</th><td class="v">${esc(e.startTime)}</td><th>שעת סיום</th><td class="v">${esc(e.endTime)}</td></tr>
${lineRows("תפריט אוכל", lines.foodItems)}${lineRows("סוגי שולחנות", lines.tables)}${lineRows("תוספות", lines.extras)}
${band("סיכום מחיר")}
<tr><td colspan="3">מחיר אולם</td><td class="n">${money(s.hallTotal)}</td></tr>
<tr><td colspan="3">סכום לפני הנחה</td><td class="n">${money(s.subtotal)}</td></tr>${discount}
<tr><td colspan="3">${vat}</td><td class="n">${money(s.vat)}</td></tr>
<tr class="total"><td colspan="3">סה"כ לתשלום</td><td class="n">${money(s.total)}</td></tr>
</table>
<table data-pin-with>
${band("תשלומים")}<tr><th>סוג ואמצעי</th><th>תאריך</th><th>אסמכתא</th><th class="n">סכום</th></tr>
${paid || `<tr><td colspan="4">טרם נרשמו תשלומים</td></tr>`}
<tr><td colspan="3">שולם</td><td class="n">${money(s.paidNet)}</td></tr>
<tr class="total"><td colspan="3">יתרה לתשלום</td><td class="n">${money(s.balance)}</td></tr>
${band("הערות")}<tr><td colspan="4" class="notes">${esc(b.terms?.notes?.trim()) || "אין"}</td></tr>
</table>
<div data-pin-spacer></div>
<table class="sign" data-pin-bottom><colgroup><col style="width:24%"><col style="width:40%"><col style="width:12%"><col style="width:24%"></colgroup>
<tr><th>חתימת הלקוח${by}</th><td>${signCell}</td><th>תאריך</th><td class="date">${signed || ""}</td></tr></table>
<a class="pin" data-pin-mark href="https://royal-moment.invalid/pin">&#8203;</a>
</body></html>`;
}

// The logo as a data URL, read once.
let logoUrl;
async function logoDataUrl() {
  if (logoUrl === undefined) {
    try { logoUrl = "data:image/png;base64," + (await fs.promises.readFile(path.join(__dirname, "..", "assets", "logo.png"))).toString("base64"); }
    catch { logoUrl = ""; }
  }
  return logoUrl;
}

// esc, day, israel, fontFaces, hallBlock, CSS: also for the staff's sheet (services/productionSheet).
module.exports = { documentHtml, logoDataUrl, esc, day, israel, fontFaces, hallBlock, CSS };
