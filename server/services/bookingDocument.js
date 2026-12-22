// The event's document for the customer to sign (design ה, chosen by the
// owner 2026-12-21): a table per subject, food and tables apart, the logo at
// the top, and the customer's signature and date at the end. Not signed in the
// system: empty cells (and fields to sign in the PDF itself); signed by hand on
// the printed copy: says so, with its date; signed on screen: the signature and
// its date. Every value is
// escaped; the page has no scripts and loads nothing but inline images and fonts.
const fs = require("node:fs");
const path = require("node:path");
const { computeBooking } = require("../../shared/bookingMath");
const { SIGNATURE_MARK, DATE_MARK } = require("./signatureFields");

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
    fonts = [400, 500].flatMap((w) => ["hebrew", "latin"].map((s) => {
      const data = fs.readFileSync(path.join(FONT_DIR, `heebo-${s}-${w}-normal.woff2`)).toString("base64");
      return `@font-face{font-family:Heebo;font-weight:${w};src:url(data:font/woff2;base64,${data}) format("woff2")}`;
    })).join("");
  } catch { fonts = ""; }
  return fonts;
}

const CSS = `@page{size:A4;margin:14mm 12mm 16mm}
*{box-sizing:border-box}body{margin:0;font-family:Heebo,Arial,sans-serif;color:#302820;font-size:11pt;direction:rtl}
.head{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #D5B36D;padding-bottom:8px;margin-bottom:12px}
.logo{height:70px}.head .meta{text-align:left;color:#756B60;font-size:10pt}.head h1{margin:0;font-size:15pt;font-weight:500;color:#302820}
table{width:100%;border-collapse:collapse;margin-bottom:10px;page-break-inside:avoid}
th,td{border:1px solid #CDBB9C;padding:5px 8px;text-align:right;font-weight:400;vertical-align:top}
th{background:#F3E8D5}caption{text-align:right;font-weight:500;color:#96702F;padding:0 0 4px}
.n{text-align:left;white-space:nowrap;direction:ltr}.total td{background:#F3E8D5;font-weight:500}.due{color:#96702F}
.mut{color:#756B60}.notes{white-space:pre-wrap}.sign td{height:70px;vertical-align:bottom;width:50%}
.signature{max-height:60px;max-width:100%;display:block}
.hand{font-weight:600}
.field{display:block;color:transparent;text-decoration:none;height:48px}.field.date{height:24px}`;

function lineTable(title, lines) {
  if (!lines.length) return "";
  const rows = lines.map((l) => `<tr><td>${esc(l.description)}</td><td class="n">${l.quantity}</td><td class="n">${money(l.unitPrice)}</td><td class="n">${money(l.lineTotal)}</td></tr>`).join("");
  const sum = lines.reduce((s, l) => s + l.lineTotal, 0);
  return `<table><caption>${title}</caption><tr><th>פריט</th><th class="n">כמות</th><th class="n">מחיר</th><th class="n">סה"כ</th></tr>${rows}
<tr class="total"><td colspan="3">סה"כ ${title}</td><td class="n">${money(sum)}</td></tr></table>`;
}

// booking: as stored; payments: its payments; logo: a data:image/png URL.
function documentHtml(booking, payments = [], { logo = "", now = new Date() } = {}) {
  const b = booking || {};
  const c = b.customer || {}, e = b.event || {}, p = b.pricing || {};
  const { lines, summary: s } = computeBooking({ ...b, payments });
  const made = israel(now);
  const phones = [c.phone, c.phone2].filter(Boolean).join(" / ");
  const discount = s.discount ? `<tr><td colspan="3">הנחה</td><td class="n">-${money(s.discount)}</td></tr>` : "";
  const vat = p.vatIncluded !== false ? `מע"מ ${esc(p.vatRate || 0)}% (כלול)` : `מע"מ ${esc(p.vatRate || 0)}%`;
  const paid = [...payments].sort((a, z) => (a.paymentNumber || 0) - (z.paymentNumber || 0))
    .map((x) => `<tr><td>${esc(TYPES[x.type] || x.type)}</td><td>${esc(METHODS[x.method] || x.method)}</td><td>${day(x.paymentDate)}</td><td>${esc(x.reference)}</td><td class="n">${x.type === "refund" ? "-" : ""}${money(x.amount)}</td></tr>`).join("");
  // Signed in the system: on screen (the image) or by hand on paper, with its date.
  const sig = b.signature?.signedAt ? b.signature : null;
  const signed = sig ? (sig.date ? day(sig.date) : israel(sig.signedAt).date) : null;
  const signCell = sig?.image && sig.method !== "manual"
    ? `<img class="signature" src="${esc(sig.image)}" alt=""><span class="mut">חתימת הלקוח (נחתם במסך${sig.signerName ? " על ידי " + esc(sig.signerName) : ""})</span>`
    : sig ? `<span class="hand">נחתם ידנית על מסמך מודפס</span><br><span class="mut">חתימת הלקוח</span>`
    : `<a class="field" href="${SIGNATURE_MARK}">&#8203;</a><span class="mut">חתימת הלקוח</span>`;
  const dateCell = signed ? `${signed}<br><span class="mut">תאריך</span>` : `<a class="field date" href="${DATE_MARK}">&#8203;</a><span class="mut">תאריך</span>`;
  return `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>אירוע ${esc(b.bookingNumber)}</title>
<style>${fontFaces()}${CSS}</style></head><body>
<div class="head">${logo ? `<img class="logo" src="${esc(logo)}" alt="ROYAL MOMENT">` : ""}
<div class="meta"><h1>הזמנת אירוע ${esc(b.bookingNumber)}</h1>הופק ${made.date}</div></div>
<table><caption>פרטי לקוח ואירוע</caption><tr><th>לקוח</th><th>טלפון</th><th>סוג אירוע</th><th>תאריך</th><th>שעת התחלה</th><th>שעת סיום</th></tr>
<tr><td>${esc(c.fullName)}</td><td class="n">${esc(phones)}</td><td>${esc(e.typeName)}</td><td>${day(e.date)}</td><td class="n">${esc(e.startTime)}</td><td class="n">${esc(e.endTime)}</td></tr></table>
<table><caption>אולם</caption><tr><th>פריט</th><th class="n">סה"כ</th></tr><tr><td>מחיר אולם</td><td class="n">${money(s.hallTotal)}</td></tr></table>
${lineTable("תפריט אוכל", lines.foodItems)}${lineTable("סוגי שולחנות", lines.tables)}${lineTable("תוספות", lines.extras)}
<table><caption>סיכום מחיר</caption>
<tr><td colspan="3">סכום לפני הנחה</td><td class="n">${money(s.subtotal)}</td></tr>${discount}
<tr><td colspan="3">${vat}</td><td class="n">${money(s.vat)}</td></tr>
<tr class="total"><td colspan="3">סה"כ לתשלום</td><td class="n">${money(s.total)}</td></tr></table>
<table><caption>תשלומים</caption><tr><th>סוג</th><th>אמצעי</th><th>תאריך</th><th>אסמכתא</th><th class="n">סכום</th></tr>
${paid || `<tr><td colspan="5" class="mut">טרם נרשמו תשלומים</td></tr>`}
<tr><td colspan="4">שולם</td><td class="n">${money(s.paidNet)}</td></tr>
<tr class="total"><td colspan="4">יתרה לתשלום</td><td class="n due">${money(s.balance)}</td></tr></table>
<table><caption>הערות</caption><tr><td class="notes">${esc(b.terms?.notes?.trim()) || "אין"}</td></tr></table>
<table class="sign"><tr><td>${signCell}</td><td>${dateCell}</td></tr></table>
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

module.exports = { documentHtml, logoDataUrl };
