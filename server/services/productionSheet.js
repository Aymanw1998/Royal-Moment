// The sheet for the kitchen and the staff: when the event is and what to
// prepare, with a box to tick beside every item. No prices, payments or
// signature; the look is the customer's document (services/bookingDocument).
const { esc, day, israel, fontFaces, hallBlock, CSS } = require("./bookingDocument");
const { showPhone } = require("../utils/phone");

const STATUS = { draft: "טיוטה, האירוע עוד לא אושר", cancelled: "האירוע בוטל" };
const band = (title) => `<tr class="band"><td colspan="4">${title}</td></tr>`;
const OWN = `.box{display:inline-block;width:15px;height:15px;border:1.5px solid #000;border-radius:2px}.c{text-align:center}
.warn{border:2px solid #000;padding:6px 10px;margin-bottom:10px;font-weight:700;font-size:13pt;text-align:center}.items td{font-size:12.5pt;padding:6px 8px}.q{font-weight:700}`;

function itemRows(title, lines = []) {
  if (!lines?.length) return "";
  const rows = lines.map((l) => `<tr><td>${esc(l.description)}</td><td class="n q">${esc(l.quantity)}</td><td class="c"><span class="box"></span></td><td></td></tr>`).join("");
  return `<table class="items"><colgroup><col style="width:46%"><col style="width:12%"><col style="width:12%"><col style="width:30%"></colgroup>
${band(title)}<tr><th>פריט</th><th class="n">כמות</th><th class="c">מוכן</th><th>הערה</th></tr>${rows}</table>`;
}

function productionHtml(booking, { logo = "", now = new Date(), hall = null } = {}) {
  const b = booking || {}, c = b.customer || {}, e = b.event || {};
  const items = itemRows("תפריט אוכל", b.foodItems) + itemRows("שולחנות", b.tables) + itemRows("תוספות", b.extras);
  return `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>דף הפקה ${esc(b.bookingNumber)}</title>
<style>${fontFaces()}${CSS}${OWN}</style></head><body>
<div class="head">${logo ? `<img class="logo" src="${esc(logo)}" alt="">` : ""}${hallBlock(hall)}
<div class="meta"><h1>דף הפקה · אירוע ${esc(b.bookingNumber)}</h1>הופק ${israel(now).date} ${israel(now).time}</div></div>
${STATUS[b.status] ? `<div class="warn">${STATUS[b.status]}</div>` : ""}
<table>
${band("פרטי האירוע")}
<tr><th>סוג אירוע</th><td>${esc(e.typeName)}</td><th>תאריך</th><td>${day(e.date) || "טרם נקבע"}</td></tr>
<tr><th>שעת התחלה</th><td class="v">${esc(e.startTime)}</td><th>שעת סיום</th><td class="v">${esc(e.endTime)}</td></tr>
<tr><th>לקוח</th><td>${esc(c.fullName)}</td><th>טלפון</th><td class="v">${esc(showPhone(c.phone))}</td></tr>
</table>
${items || `<table>${band("פריטים")}<tr><td colspan="4">לא נבחרו פריטים</td></tr></table>`}
<table>${band("הערות")}<tr><td colspan="4" class="notes">${esc(b.terms?.notes?.trim()) || "אין"}</td></tr></table>
</body></html>`;
}

module.exports = { productionHtml };
