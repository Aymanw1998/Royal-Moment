// The event's document for the customer to sign (design ה): tables per
// subject, food and tables apart, the logo printed; signed on paper or on screen.
const assert = require("node:assert/strict");
const test = require("node:test");
const { documentHtml } = require("../services/bookingDocument");
const { useApp } = require("./helpers/app");
const { SettingsModelDef } = require("../Entities/Settings/settings.model");
const { withTotals } = require("../services/bookings");
const { SIGNATURE_MARK } = require("../services/signatureFields");

const app = useApp(test);
let dana;

const NOW = new Date("2026-12-21T10:00:00Z");
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const booking = (over = {}) => withTotals({
  _id: "a".repeat(24), bookingNumber: 100245, status: "approved",
  customer: { fullName: "משפחת <b>כהן</b>", phone: "0501234567" },
  event: { typeName: "חתונה", date: "2027-01-14", startTime: "19:00", endTime: "23:00", guests: 300 },
  foodItems: [{ description: "מנה עיקרית", quantity: 300, unitPrice: 15000 }],
  tables: [{ description: "שולחן עגול", quantity: 30, unitPrice: 10000 }],
  extras: [],
  pricing: { hallPrice: 1500000, vatRate: 18, vatIncluded: true, discountType: "none", discountValue: 0 },
  terms: { notes: "אין להכניס אוכל מבחוץ" },
  ...over,
}, [{ type: "deposit", method: "bit", paymentDate: "2026-12-21", amount: 500000 }]);
const PAYMENTS = [{ paymentNumber: 1, type: "deposit", method: "bit", paymentDate: "2026-12-21", amount: 500000 }];

test("document: one table for everything (design A inside C): a gold heading row per part, a total per part; the logo, money and escaping", () => {
  const html = documentHtml(booking(), PAYMENTS, { logo: PNG, now: NOW });
  const at = (s) => { const i = html.indexOf(s); assert.ok(i >= 0, s); return i; };
  const band = (t) => `<tr class="band"><td colspan="4">${t}</td></tr>`;
  const order = [band("פרטי לקוח ואירוע"), band("תפריט אוכל"), "סה\"כ תפריט אוכל", band("סוגי שולחנות"), "סה\"כ סוגי שולחנות", band("סיכום מחיר"), "מחיר אולם", "סכום לפני הנחה", band("תשלומים"), band("הערות"), "חתימת הלקוח"].map(at);
  assert.equal(html.match(/<table/g).length, 3, "the parts, the payments and notes (they may move with the signature), the signature");
  assert.ok(html.includes("<table data-pin-with>\n" + band("תשלומים")));
  assert.ok(/<\/table>\s*<div data-pin-spacer><\/div>\s*<table class="sign" data-pin-bottom>[\s\S]*?<\/table>\s*<a class="pin" data-pin-mark href="https:\/\/royal-moment.invalid\/pin">/.test(html), "the signature and date: a table of their own, pinned to the bottom of the last page");
  assert.ok(html.includes('<body data-bottom-mm="16">'), "the bottom margin, for pinning");
  assert.ok(!html.includes("<caption"));
  assert.ok(!html.includes(band("אולם")) && !html.includes("סה\"כ אולם"), "the hall is one row of the price summary, not a part of its own");
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(html.includes(`<img class="logo" src="${PNG}"`));
  assert.ok(html.includes("משפחת &lt;b&gt;כהן&lt;/b&gt;"));
  assert.ok(!html.includes("<b>כהן"));
  assert.ok(html.includes("15,000 ₪") && html.includes("45,000 ₪") && html.includes("3,000 ₪") && html.includes("63,000 ₪") && html.includes("58,000 ₪"));
  assert.ok(html.includes("14.01.2027") && html.includes("ביט") && html.includes("מקדמה"));
  assert.ok(html.includes("אין להכניס אוכל מבחוץ"));
  assert.ok(html.includes("<th>תאריך</th><td>14.01.2027</td>"), "a cell for each");
  // Every detail sits at the right of its own cell, beside its label (not pushed to the far side).
  assert.ok(html.includes("<th>שעת התחלה</th><td class=\"v\">19:00</td><th>שעת סיום</th><td class=\"v\">23:00</td>"));
  assert.ok(html.includes("<th>טלפון</th><td class=\"v\">050-123-4567</td>"));
  assert.ok(/body\{[^}]*font-size:11\.5pt/.test(html), "large enough to read on paper");
  assert.ok(html.includes(".v{direction:ltr;text-align:right}"));
  const empty = documentHtml(booking({ terms: {} }), PAYMENTS, { logo: PNG, now: NOW });
  assert.ok(empty.includes('<td colspan="4" class="notes">אין</td>'), "no notes: אין");
  assert.ok(!html.includes("תוספות"), "no extras table when there are none");
  assert.ok(!html.includes("<script"));
  assert.ok(!html.includes("אורחים"), "no guest count");
});

test("document: signed on screen shows the signature and its date; signed by hand says so with its date; unsigned leaves the cells empty, with fields to sign in the PDF", () => {
  const unsigned = documentHtml(booking(), PAYMENTS, { logo: PNG, now: NOW });
  assert.ok(!unsigned.includes('class="signature"') && !unsigned.includes("נחתם"));
  assert.ok(unsigned.includes(`href="${SIGNATURE_MARK}"`), "a mark for the signature field in the PDF itself");
  assert.ok(!unsigned.includes("field date") && !unsigned.includes("/field/date"), "no date field: the date cell stays empty, to fill by pen");
  const screen = documentHtml(booking({ signature: { method: "screen", image: PNG, signerName: "דנה <לוי>", date: "2026-12-20", signedAt: "2026-12-21T16:42:00Z" } }), PAYMENTS, { logo: PNG, now: NOW });
  assert.ok(screen.includes("נחתם במסך על ידי דנה &lt;לוי&gt;"), "who signed, escaped");
  assert.ok(screen.includes(`<img class="signature" src="${PNG}"`));
  assert.ok(screen.includes("20.12.2026"), "the date chosen when signing");
  assert.ok(!screen.includes(SIGNATURE_MARK), "signed: no field to sign");
  const manual = documentHtml(booking({ signature: { method: "manual", date: "2026-12-19", signedAt: "2026-12-21T16:42:00Z" } }), PAYMENTS, { logo: PNG, now: NOW });
  assert.ok(manual.includes("נחתם ידנית על מסמך מודפס") && manual.includes("19.12.2026"));
  assert.ok(!manual.includes('class="signature"') && !manual.includes(SIGNATURE_MARK));
});

// A new hall and its user Dana, one booking made through the route; the PDF
// tool and the signing fields replaced as given. The clock stands at NOW.
async function startApp({ renderPdf, addFields = async (pdf) => pdf } = {}) {
  const hall = await app.hall();
  await SettingsModelDef.forHall(hall._id).save({ vat: { rate: 18, included: true }, eventTypes: [{ id: "wedding", name: "חתונה" }] });
  dana = await app.user({ hallId: hall._id, role: "manager", firstName: "דנה", lastName: "לוי" });
  app.swap(require("../utils/clock"), "now", () => NOW);
  app.swap(require("../services/renderReportPdf"), "renderReportPdf", renderPdf);
  app.swap(require("../services/signatureFields"), "addSignatureFields", addFields);
  const call = async (method, path, body, headers = {}) => {
    const res = await app.call(method, "/api/bookings" + path, { as: dana, body, headers });
    const type = res.headers.get("content-type") || "";
    return { status: res.status, type, headers: Object.fromEntries(res.headers), body: type.includes("json") ? res.body : res.buffer };
  };
  const b = (await call("POST", "", { requestId: "r1", customer: { fullName: "דנה לוי", phone: "0501234567" },
    event: { typeId: "wedding", date: "2026-12-24", startTime: "19:00", endTime: "23:00" },
    foodItems: [{ description: "מנה", quantity: 10, unitPrice: 1000 }] })).body.booking;
  const server = { close() {} };
  return { server, call, b };
}

test("GET /:id/document answers the PDF; no PDF tool says so in Hebrew", async (t) => {
  if (!app.available(t)) return;
  let html = "";
  const { server, call, b } = await startApp({ renderPdf: async (input) => { html = input.html; return Buffer.from("%PDF-1.7 test"); } });
  try {
    const res = await call("GET", "/" + b.id + "/document");
    assert.equal(res.status, 200);
    assert.match(res.type, /application\/pdf/);
    assert.equal(res.body.toString(), "%PDF-1.7 test");
    assert.ok(html.includes(String(b.bookingNumber)) && html.includes("דנה לוי"));
  } finally { server.close(); }
  const off = await startApp({ renderPdf: async () => { throw Object.assign(new Error("x"), { code: "PDF_UNAVAILABLE" }); } });
  try {
    const res = await off.call("GET", "/" + off.b.id + "/document");
    assert.equal(res.status, 503);
    assert.match(res.body.message, /[א-ת]/);
  } finally { off.server.close(); }
});

test("signature: by hand or on screen, with a date (not after today); the image never goes back; changing the event's details removes it", async (t) => {
  if (!app.available(t)) return;
  const { server, call, b } = await startApp({ renderPdf: async () => Buffer.from("%PDF") });
  try {
    for (const [body, field] of [
      [{ date: "2026-12-20" }, "method"], [{ method: "pen", date: "2026-12-20" }, "method"],
      [{ method: "screen", image: "", date: "2026-12-20" }, "image"], [{ method: "screen", image: "data:image/jpeg;base64,AAAA", date: "2026-12-20" }, "image"],
      [{ method: "screen", image: "data:image/png;base64," + "A".repeat(95000), date: "2026-12-20" }, "image"],
      [{ method: "screen", image: "data:image/png;base64,AAAA", date: "2026-12-20" }, "image"], [{ method: "screen", image: PNG.slice(0, 60), date: "2026-12-20" }, "image"],
      [{ method: "screen", image: PNG, date: "2026-12-20", signerName: "דנה" }, "accepted"], [{ method: "screen", image: PNG, date: "2026-12-20", accepted: true, signerName: "  " }, "signerName"],
      [{ method: "screen", image: PNG, date: "2026-12-20", accepted: true, signerName: "א".repeat(101) }, "signerName"],
      [{ method: "manual", date: "2026-13-01" }, "date"], [{ method: "manual" }, "date"], [{ method: "manual", date: "2026-12-22" }, "date"],
    ]) {
      const bad = await call("POST", "/" + b.id + "/signature", body);
      assert.equal(bad.status, 400, JSON.stringify(body));
      assert.equal(bad.body.field, field);
      assert.match(bad.body.message, /[א-ת]/);
    }
    const manual = await call("POST", "/" + b.id + "/signature", { method: "manual", date: "2026-12-19" });
    assert.equal(manual.status, 200);
    assert.deepEqual(manual.body.booking.signature, { method: "manual", date: "2026-12-19", signedAt: NOW.toISOString(), signedBy: dana._id });
    const screen = await call("POST", "/" + b.id + "/signature", { method: "screen", image: PNG, date: "2026-12-21", accepted: true, signerName: " דנה לוי " });
    assert.equal(screen.status, 200);
    assert.deepEqual(screen.body.booking.signature, { method: "screen", date: "2026-12-21", signerName: "דנה לוי", signedAt: NOW.toISOString(), signedBy: dana._id }, "no image");
    const status = await call("PUT", "/" + b.id + "/status", { status: "draft" });
    assert.ok(status.body.booking.signature, "a status change keeps it");
    const edited = await call("PUT", "/" + b.id, { event: { ...b.event, endTime: "23:30" } });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.booking.signature, undefined, "the customer signed other details");
  } finally { server.close(); }
});

test("document: unsigned, the PDF gets the fields to sign in it; signed (by hand or on screen), it does not", async (t) => {
  if (!app.available(t)) return;
  const seen = [];
  const { server, call, b } = await startApp({ renderPdf: async () => Buffer.from("%PDF"), addFields: async (pdf) => { seen.push(pdf.toString()); return Buffer.from("%PDF with fields"); } });
  try {
    const withFields = await call("GET", "/" + b.id + "/document");
    assert.equal(withFields.body.toString(), "%PDF with fields");
    assert.equal(withFields.headers["x-sign-fields"], undefined);
    await call("POST", "/" + b.id + "/signature", { method: "manual", date: "2026-12-21" });
    assert.equal((await call("GET", "/" + b.id + "/document")).body.toString(), "%PDF");
    assert.equal(seen.length, 1);
  } finally { server.close(); }
});

test("no upload of a signed PDF", async (t) => {
  if (!app.available(t)) return;
  const { server, call, b } = await startApp({ renderPdf: async () => Buffer.from("%PDF") });
  try {
    assert.equal((await call("GET", "/" + b.id + "/signed-pdf")).status, 404);
    const up = await call("POST", "/" + b.id + "/signed-pdf", undefined, { "content-type": "application/pdf" });
    assert.equal(up.status, 404);
    assert.equal(b.signedPdf, undefined);
  } finally { server.close(); }
});

test("document: when adding the fields fails, the PDF still comes, without them", async (t) => {
  if (!app.available(t)) return;
  const { server, call, b } = await startApp({ renderPdf: async () => Buffer.from("%PDF plain"), addFields: async () => { throw new Error("broken"); } });
  try {
    const res = await call("GET", "/" + b.id + "/document");
    assert.equal(res.status, 200);
    assert.equal(res.body.toString(), "%PDF plain");
    assert.equal(res.headers["x-sign-fields"], "missing", "the screen is told the fields are missing");
  } finally { server.close(); }
});

test("signature: a cancelled event is not signed", async (t) => {
  if (!app.available(t)) return;
  const { server, call, b } = await startApp({ renderPdf: async () => Buffer.from("%PDF") });
  try {
    assert.equal((await call("POST", "/" + b.id + "/cancel", { reason: "" })).status, 200);
    const res = await call("POST", "/" + b.id + "/signature", { method: "manual", date: "2026-12-20" });
    assert.equal(res.status, 409);
    assert.match(res.body.message, /[א-ת]/);
  } finally { server.close(); }
});

test("the PDF's logo: the hall's own, else the system's - for every hall, not only the first", async () => {
  const { hallLogoFor } = require("../Entities/Bookings/booking.controller");
  const halls = { findById: async (id) => ({ own: { logoExt: "png" }, plain: { logoExt: "" }, first: { legacyLogo: true } })[id] || null };
  const logos = { dataUrl: async (id, ext) => `data:own-${id}.${ext}` };
  const logoOf = hallLogoFor({ halls, logos, systemLogo: async () => "data:system" });
  assert.equal(await logoOf("own"), "data:own-own.png");
  assert.equal(await logoOf("plain"), "data:system");
  assert.equal(await logoOf("first"), "data:system");
});

test("the text is a little smaller than before: 11.5pt", () => {
  const { documentHtml } = require("../services/bookingDocument");
  assert.ok(/body\{[^}]*font-size:11\.5pt/.test(documentHtml({ bookingNumber: 1 }, [])));
});

test("the look: every text is pure black, the headings are bold", () => {
  const html = documentHtml(booking(), PAYMENTS, { logo: PNG, now: NOW });
  const css = html.replace(/@font-face\{[^}]*\}/g, "");
  const colors = [...css.matchAll(/[;{]color:([^;}]+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(colors)].sort(), ["#000", "transparent"], "transparent: the marks only");
  assert.ok(/font-weight:700;src/.test(html), "the bold font is inside the document");
  for (const part of [/th\{[^}]*font-weight:700/, /\.band td\{[^}]*font-weight:700/, /h1\{[^}]*font-weight:700/]) assert.match(css, part);
});

test("the signature row: each heading beside its value, the date centred and bold", () => {
  const row = (over) => /<table class="sign"[^>]*>([\s\S]*?)<\/table>/.exec(documentHtml(booking(over), PAYMENTS, { logo: PNG, now: NOW }))[1];
  const signed = row({ signature: { method: "screen", image: PNG, signerName: "דנה", date: "2026-12-20", signedAt: "2026-12-21T16:42:00Z" } });
  assert.match(signed, /<th>חתימת הלקוח<span class="by">נחתם במסך על ידי דנה<\/span><\/th><td><img class="signature"[^>]*><\/td><th>תאריך<\/th><td class="date">20\.12\.2026<\/td>/);
  assert.match(row({ signature: { method: "manual", date: "2026-12-19", signedAt: "2026-12-21T16:42:00Z" } }), /<th>חתימת הלקוח<\/th><td>נחתם ידנית על מסמך מודפס<\/td><th>תאריך<\/th><td class="date">19\.12\.2026<\/td>/);
  assert.match(row({}), /<th>חתימת הלקוח<\/th><td><a class="field"[^>]*>.*?<\/a><\/td><th>תאריך<\/th><td class="date"><\/td>/);
  const css = documentHtml(booking(), PAYMENTS, { now: NOW });
  assert.match(css, /\.sign td\{[^}]*text-align:center[^}]*vertical-align:middle/);
  assert.match(css, /\.sign \.date\{[^}]*font-weight:700/);
});
