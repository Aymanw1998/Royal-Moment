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
const { SIGNATURE_MARK, DATE_MARK } = require("../services/signatureFields");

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
  terms: { customerNotes: "אין להכניס אוכל מבחוץ", internalNotes: "סוד פנימי" },
  ...over,
}, [{ type: "deposit", method: "bit", paymentDate: "2026-12-21", amount: 500000 }]);
const PAYMENTS = [{ paymentNumber: 1, type: "deposit", method: "bit", paymentDate: "2026-12-21", amount: 500000 }];

test("document: the sections in order, food and tables in their own tables, the logo, money and escaping", () => {
  const html = documentHtml(booking(), PAYMENTS, { logo: PNG, now: NOW });
  const at = (s) => { const i = html.indexOf(s); assert.ok(i >= 0, s); return i; };
  const order = ["פרטי לקוח ואירוע", "מחיר אולם", "תפריט אוכל", "סוגי שולחנות", "סיכום מחיר", "תשלומים", "תנאים והערות", "חתימת הלקוח"].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(html.includes(`<img class="logo" src="${PNG}"`));
  assert.ok(html.includes("משפחת &lt;b&gt;כהן&lt;/b&gt;"));
  assert.ok(!html.includes("<b>כהן"));
  assert.ok(html.includes("45,000 ₪") && html.includes("3,000 ₪") && html.includes("63,000 ₪") && html.includes("58,000 ₪"));
  assert.ok(html.includes("14.01.2027") && html.includes("ביט") && html.includes("מקדמה"));
  assert.ok(html.includes("אין להכניס אוכל מבחוץ"));
  assert.ok(!html.includes("סוד פנימי"), "internal notes stay inside");
  assert.ok(!html.includes("תוספות"), "no extras table when there are none");
  assert.ok(!html.includes("<script"));
  assert.ok(!html.includes("אורחים"), "no guest count");
});

test("document: signed on screen shows the signature and when; unsigned leaves the cells empty to sign by pen", () => {
  const unsigned = documentHtml(booking(), PAYMENTS, { logo: PNG, now: NOW });
  assert.ok(!unsigned.includes('class="signature"'));
  assert.ok(unsigned.includes(`href="${SIGNATURE_MARK}"`) && unsigned.includes(`href="${DATE_MARK}"`), "marks for the fields signed in the PDF itself");
  const signed = documentHtml(booking({ signature: { image: PNG, signedAt: "2026-12-21T16:42:00Z" } }), PAYMENTS, { logo: PNG, now: NOW });
  assert.ok(signed.includes(`<img class="signature" src="${PNG}"`));
  assert.ok(signed.includes("21.12.2026 18:42"), "Israel time");
  assert.ok(!signed.includes(SIGNATURE_MARK) && !signed.includes(DATE_MARK), "signed on screen: no fields to sign");
});

function memorySignedPdfs() {
  const rows = [];
  return { rows, async create(doc) { rows.push({ ...doc, _id: String(rows.length + 1) }); return rows.at(-1); },
    async latestFor(id) { return [...rows].reverse().find((r) => r.bookingId === String(id)) || null; } };
}

async function startApp({ renderPdf, addFields = async (pdf) => pdf } = {}) {
  const signedPdfs = memorySignedPdfs();
  const bookings = memoryBookings();
  const router = createBookingsRouter({
    model: bookings, payments: memoryPayments(), slots: memorySlots(), bin: { async put() {}, async drop() {} },
    settings: { get: async () => ({ vat: { rate: 18, included: true }, eventTypes: [{ id: "wedding", name: "חתונה" }] }) },
    protect: [(req, res, next) => { req.actor = { id: "u1", name: "דנה" }; next(); }],
    holderOf: async () => null, now: () => NOW, renderPdf, logo: async () => PNG, addFields, signedPdfs,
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
    return { status: res.status, type, body: type.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
  const b = (await call("POST", "", { requestId: "r1", customer: { fullName: "דנה לוי", phone: "0501234567" },
    event: { typeId: "wedding", date: "2026-12-24", startTime: "19:00", endTime: "23:00", guests: 10 },
    foodItems: [{ description: "מנה", quantity: 10, unitPrice: 1000 }] })).body.booking;
  const send = async (path, body, type = "application/pdf") => {
    const res = await fetch(base + path, { method: "POST", headers: { "content-type": type }, body });
    return { status: res.status, body: await res.json() };
  };
  return { server, call, send, b, signedPdfs };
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

test("signature: saved on screen, never sent back as an image; a bad image is refused; changing the event's details removes it", async () => {
  const { server, call, b } = await startApp({ renderPdf: async () => Buffer.from("%PDF") });
  try {
    for (const image of ["", "data:image/jpeg;base64,AAAA", "data:image/png;base64," + "A".repeat(95000), 5]) {
      const bad = await call("POST", "/" + b.id + "/signature", { image });
      assert.equal(bad.status, 400);
      assert.equal(bad.body.field, "image");
    }
    const signed = await call("POST", "/" + b.id + "/signature", { image: PNG });
    assert.equal(signed.status, 200);
    assert.equal(signed.body.booking.signature.signedAt, NOW.toISOString());
    assert.equal(signed.body.booking.signature.image, undefined);
    const status = await call("PUT", "/" + b.id + "/status", { status: "approved" });
    assert.ok(status.body.booking.signature, "a status change keeps it");
    const edited = await call("PUT", "/" + b.id, { event: { ...b.event, endTime: "23:30" } });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.booking.signature, undefined, "the customer signed other details");
  } finally { server.close(); }
});

test("document: unsigned, the PDF gets the fields to sign in it; signed on screen, it does not", async () => {
  const seen = [];
  const { server, call, b } = await startApp({ renderPdf: async () => Buffer.from("%PDF"), addFields: async (pdf) => { seen.push(pdf.toString()); return Buffer.from("%PDF with fields"); } });
  try {
    const first = await call("GET", "/" + b.id + "/document");
    assert.equal(first.body.toString(), "%PDF with fields");
    await call("POST", "/" + b.id + "/signature", { image: PNG });
    const second = await call("GET", "/" + b.id + "/document");
    assert.equal(second.body.toString(), "%PDF");
    assert.equal(seen.length, 1);
  } finally { server.close(); }
});

test("signed PDF: uploaded back to the event and downloaded; not a PDF or too big is refused in Hebrew; after an edit it is marked as signed on earlier details", async () => {
  const { server, call, send, b, signedPdfs } = await startApp({ renderPdf: async () => Buffer.from("%PDF") });
  try {
    const none = await call("GET", "/" + b.id + "/signed-pdf");
    assert.equal(none.status, 404);
    assert.match(none.body.message, /[א-ת]/);
    for (const [body, type] of [["hello", "application/pdf"], ["", "application/pdf"], [JSON.stringify({ a: 1 }), "application/json"]]) {
      const bad = await send("/" + b.id + "/signed-pdf", body, type);
      assert.equal(bad.status, 400, type + " " + body);
      assert.equal(bad.body.field, "file");
      assert.match(bad.body.message, /[א-ת]/);
    }
    const big = await send("/" + b.id + "/signed-pdf", Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(10 * 1024 * 1024)]));
    assert.equal(big.status, 413);
    assert.match(big.body.message, /[א-ת]/);
    const file = Buffer.from("%PDF-1.7 signed /ByteRange [0 1 2 3]");
    const up = await send("/" + b.id + "/signed-pdf", file);
    assert.equal(up.status, 200);
    assert.deepEqual(up.body.booking.signedPdf, { uploadedAt: NOW.toISOString(), uploadedBy: "u1", size: file.length, digital: true, current: true });
    assert.equal(signedPdfs.rows.length, 1);
    const back = await call("GET", "/" + b.id + "/signed-pdf");
    assert.equal(back.status, 200);
    assert.match(back.type, /application\/pdf/);
    assert.deepEqual(back.body, file);
    const edited = await call("PUT", "/" + b.id, { event: { ...b.event, endTime: "23:30" } });
    assert.equal(edited.body.booking.signedPdf.current, false, "signed on earlier details");
    assert.equal((await call("GET", "/" + b.id + "/signed-pdf")).status, 200, "the signed file is kept");
  } finally { server.close(); }
});
