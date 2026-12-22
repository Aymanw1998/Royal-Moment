// The event's document for the customer to sign (design ה): tables per
// subject, food and tables apart, the logo printed; signed on paper or on screen.
const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const express = require("express");
const { documentHtml } = require("../services/bookingDocument");
const { createBookingsRouter } = require("../Entities/Bookings/Bookings.route");
const { withTotals } = require("../services/bookings");
const { memoryBookings, memoryPayments, memorySlots } = require("./helpers/memoryBookings");
const { SIGNATURE_MARK } = require("../services/signatureFields");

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
  const order = [band("פרטי לקוח ואירוע"), band("אולם"), "מחיר אולם", band("תפריט אוכל"), "סה\"כ תפריט אוכל", band("סוגי שולחנות"), "סה\"כ סוגי שולחנות", band("סיכום מחיר"), band("תשלומים"), band("הערות"), "חתימת הלקוח"].map(at);
  assert.equal(html.match(/<table/g).length, 2, "one table for everything, and the signature apart");
  assert.ok(/<\/table>\s*<div data-pin-spacer><\/div>\s*<table class="sign" data-pin-bottom>[\s\S]*?<\/table>\s*<a class="pin" data-pin-mark href="https:\/\/royal-moment.invalid\/pin">/.test(html), "the signature and date: a table of their own, pinned to the bottom of the last page");
  assert.ok(html.includes('<body data-bottom-mm="16">'), "the bottom margin, for pinning");
  assert.ok(!html.includes("<caption"));
  assert.ok(html.includes("סה\"כ אולם"));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(html.includes(`<img class="logo" src="${PNG}"`));
  assert.ok(html.includes("משפחת &lt;b&gt;כהן&lt;/b&gt;"));
  assert.ok(!html.includes("<b>כהן"));
  assert.ok(html.includes("45,000 ₪") && html.includes("3,000 ₪") && html.includes("63,000 ₪") && html.includes("58,000 ₪"));
  assert.ok(html.includes("14.01.2027") && html.includes("ביט") && html.includes("מקדמה"));
  assert.ok(html.includes("אין להכניס אוכל מבחוץ"));
  assert.ok(html.includes("<th>תאריך</th><td>14.01.2027</td>"), "a cell for each");
  // Every detail sits at the right of its own cell, beside its label (not pushed to the far side).
  assert.ok(html.includes("<th>שעת התחלה</th><td class=\"v\">19:00</td><th>שעת סיום</th><td class=\"v\">23:00</td>"));
  assert.ok(html.includes("<th>טלפון</th><td class=\"v\">0501234567</td>"));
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

async function startApp({ renderPdf, addFields = async (pdf) => pdf } = {}) {
  const bookings = memoryBookings();
  const router = createBookingsRouter({
    model: bookings, payments: memoryPayments(), slots: memorySlots(), bin: { async put() {}, async drop() {} },
    settings: { get: async () => ({ vat: { rate: 18, included: true }, eventTypes: [{ id: "wedding", name: "חתונה" }] }) },
    protect: [(req, res, next) => { req.actor = { id: "u1", name: "דנה" }; next(); }],
    holderOf: async () => null, now: () => NOW, renderPdf, logo: async () => PNG, addFields,
  });
  const app = express();
  app.use(express.json());
  app.use("/api/bookings", router);
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}/api/bookings`;
  const call = async (method, path, body) => {
    const res = await fetch(base + path, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const type = res.headers.get("content-type") || "";
    return { status: res.status, type, headers: Object.fromEntries(res.headers), body: type.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
  const b = (await call("POST", "", { requestId: "r1", customer: { fullName: "דנה לוי", phone: "0501234567" },
    event: { typeId: "wedding", date: "2026-12-24", startTime: "19:00", endTime: "23:00" },
    foodItems: [{ description: "מנה", quantity: 10, unitPrice: 1000 }] })).body.booking;
  return { server, call, b };
}

test("GET /:id/document answers the PDF; no PDF tool says so in Hebrew", async () => {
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

test("signature: by hand or on screen, with a date (not after today); the image never goes back; changing the event's details removes it", async () => {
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
    assert.deepEqual(manual.body.booking.signature, { method: "manual", date: "2026-12-19", signedAt: NOW.toISOString(), signedBy: "u1" });
    const screen = await call("POST", "/" + b.id + "/signature", { method: "screen", image: PNG, date: "2026-12-21", accepted: true, signerName: " דנה לוי " });
    assert.equal(screen.status, 200);
    assert.deepEqual(screen.body.booking.signature, { method: "screen", date: "2026-12-21", signerName: "דנה לוי", signedAt: NOW.toISOString(), signedBy: "u1" }, "no image");
    const status = await call("PUT", "/" + b.id + "/status", { status: "draft" });
    assert.ok(status.body.booking.signature, "a status change keeps it");
    const edited = await call("PUT", "/" + b.id, { event: { ...b.event, endTime: "23:30" } });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.booking.signature, undefined, "the customer signed other details");
  } finally { server.close(); }
});

test("document: unsigned, the PDF gets the fields to sign in it; signed (by hand or on screen), it does not", async () => {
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

test("no upload of a signed PDF", async () => {
  const { server, call, b } = await startApp({ renderPdf: async () => Buffer.from("%PDF") });
  try {
    assert.equal((await call("GET", "/" + b.id + "/signed-pdf")).status, 404);
    const up = await fetch(server.address && `http://127.0.0.1:${server.address().port}/api/bookings/${b.id}/signed-pdf`, { method: "POST", headers: { "content-type": "application/pdf" }, body: "%PDF-1.7" });
    assert.equal(up.status, 404);
    assert.equal(b.signedPdf, undefined);
  } finally { server.close(); }
});

test("document: when adding the fields fails, the PDF still comes, without them", async () => {
  const { server, call, b } = await startApp({ renderPdf: async () => Buffer.from("%PDF plain"), addFields: async () => { throw new Error("broken"); } });
  try {
    const res = await call("GET", "/" + b.id + "/document");
    assert.equal(res.status, 200);
    assert.equal(res.body.toString(), "%PDF plain");
    assert.equal(res.headers["x-sign-fields"], "missing", "the screen is told the fields are missing");
  } finally { server.close(); }
});

test("signature: a cancelled event is not signed", async () => {
  const { server, call, b } = await startApp({ renderPdf: async () => Buffer.from("%PDF") });
  try {
    assert.equal((await call("POST", "/" + b.id + "/cancel", { reason: "" })).status, 200);
    const res = await call("POST", "/" + b.id + "/signature", { method: "manual", date: "2026-12-20" });
    assert.equal(res.status, 409);
    assert.match(res.body.message, /[א-ת]/);
  } finally { server.close(); }
});

test("the PDF's logo: the hall's own, else the system's - for every hall, not only the first", async () => {
  const { hallLogoFor } = require("../Entities/Bookings/Bookings.route");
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
