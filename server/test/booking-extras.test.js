// Around a booking: its history, the document by e-mail and the staff's sheet.
// The real server on a real test database; only the PDF and the mail are swapped.
const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const { useApp } = require("./helpers/app");
const { BookingHistory } = require("../Entities/Bookings/history.model");
const { productionHtml } = require("../services/productionSheet");
const { clearRateLimits } = require("../middleware/rateLimit");

const app = useApp(test);
const NOW = new Date("2026-12-21T10:00:00Z");
const MONEY = /₪|מחיר|תשלום|הנחה|price|amount/i;

async function startApp() {
  await app.clear();
  clearRateLimits();
  const hall = await app.hall({ name: "אולם אור", phone: "+97248123456" });
  const dana = await app.user({ hallId: hall._id, role: "manager", firstName: "דנה", lastName: "כהן" });
  app.swap(require("../utils/clock"), "now", () => NOW);
  const pages = [];
  app.swap(require("../services/renderReportPdf"), "renderReportPdf", async ({ html }) => { pages.push(html); return Buffer.from("%PDF-1.4 test"); });
  app.swap(require("../services/signatureFields"), "addSignatureFields", async (pdf) => pdf);
  const call = (method, path, body, as = dana) => app.call(method, "/api" + path, { as, body });
  const made = await call("POST", "/bookings", { requestId: "r1", customer: { fullName: "משפחת לוי", phone: "0501234567" },
    event: { typeId: "wedding", date: "2026-12-24", startTime: "19:00", endTime: "23:00" },
    foodItems: [{ description: "מנה", quantity: 100, unitPrice: 12000 }], tables: [], extras: [], pricing: { hallPrice: 500000 }, terms: { notes: "ללא אגוזים" } });
  assert.equal(made.status, 201);
  return { hall, dana, call, pages, booking: made.body.booking };
}
// The address without money (fetch may not send another Host).
const bare = (user, path) => new Promise((resolve, reject) => http.get({ host: "127.0.0.1", port: new URL(app.base).port, path: "/api" + path, headers: { host: "royal.example.org", authorization: `Bearer ${user.token}` } }, (res) => {
  let text = "";
  res.on("data", (c) => { text += c; }).on("end", () => resolve({ status: res.statusCode, text }));
}).on("error", reject));

test("history: who did what, with the old and the new value; money only where money is shown", async (t) => {
  if (!app.available(t)) return;
  const { dana, call, booking: b } = await startApp();
  const get = async () => (await call("GET", `/bookings/${b.id}`)).body.booking;
  const put = async (patch) => { const now = await get(); const r = await call("PUT", `/bookings/${b.id}`, { ...now, ...patch, baseVersion: now.updatedAt }); assert.equal(r.status, 200, JSON.stringify(r.body)); };
  await put({ customer: { ...b.customer, phone: "0527654321" }, foodItems: [{ description: "מנה", quantity: 120, unitPrice: 13000 }, { description: "קינוח", quantity: 50, unitPrice: 100 }] });
  await put({}); // nothing changed: no line
  await put({ pricing: { ...b.pricing, hallPrice: 600000 } });
  const pay = await call("POST", `/bookings/${b.id}/payments`, { paymentDate: "2026-12-20", type: "deposit", method: "cash", amount: 15000, baseVersion: (await get()).updatedAt });
  assert.equal(pay.status, 201);
  const { history } = (await call("GET", `/bookings/${b.id}/history`)).body;
  assert.deepEqual(history.map((h) => h.action), ["payment_added", "updated", "updated", "created"]);
  assert.ok(history.every((h) => h.by === "דנה כהן"));
  assert.deepEqual(history[2].changes, [
    { label: "טלפון", from: "050-123-4567", to: "052-765-4321" },
    { label: "תפריט אוכל: מנה", from: "כמות 100", to: "כמות 120" },
    { label: "תפריט אוכל: מנה · מחיר ליחידה", from: "120 ₪", to: "130 ₪" },
    { label: "תפריט אוכל: קינוח", from: "", to: "כמות 50" },
  ]);
  assert.deepEqual(history[1].changes, [{ label: "מחיר אולם", from: "5,000 ₪", to: "6,000 ₪" }]);
  assert.match(history[0].changes[0].to, /מקדמה 150 ₪ · מזומן · 20\.12\.2026/);

  const there = await bare(dana, `/bookings/${b.id}/history`);
  assert.equal(there.status, 200);
  assert.doesNotMatch(there.text, MONEY);
  assert.deepEqual(JSON.parse(there.text).history.map((h) => h.action), ["updated", "created"]);
});

test("history: another hall cannot read it; it survives the recycle bin and is deleted for good with the booking", async (t) => {
  if (!app.available(t)) return;
  const { call, booking: b } = await startApp();
  const other = await app.user({ hallId: (await app.hall())._id, role: "manager" });
  assert.equal((await call("GET", `/bookings/${b.id}/history`, undefined, other)).status, 404);
  const remove = async () => {
    const now = (await call("GET", `/bookings/${b.id}`)).body.booking;
    assert.equal((await call("DELETE", `/bookings/${b.id}`, { baseVersion: now.updatedAt })).status, 200);
    return (await call("GET", "/trash")).body.items[0].id;
  };
  assert.equal((await call("POST", `/trash/${await remove()}/restore`)).status, 200);
  const { history } = (await call("GET", `/bookings/${b.id}/history`)).body;
  assert.deepEqual(history.map((h) => h.action), ["restored", "deleted", "created"]);
  assert.equal((await call("DELETE", `/trash/${await remove()}`)).status, 200);
  assert.equal(await BookingHistory.countDocuments({ bookingId: b.id }), 0);
});

test("a history line that cannot be written never fails the save", async (t) => {
  if (!app.available(t)) return;
  const { call, booking: b } = await startApp();
  app.swap(BookingHistory, "create", async () => { throw new Error("history is down"); });
  assert.equal((await call("PUT", `/bookings/${b.id}/status`, { status: "draft", baseVersion: b.updatedAt })).status, 200);
});

test("the document by e-mail: the PDF goes to the one address given, and the history says so", async (t) => {
  if (!app.available(t)) return;
  const { dana, call, booking: b } = await startApp();
  const mail = require("../utils/sendEmail"), sent = [];
  app.swap(mail, "smtpConfigured", () => true);
  app.swap(mail, "sendEmail", async (to, message) => { sent.push({ to, ...message }); });
  for (const to of ["", "no", "a@b.co,c@d.co", "a@b.co\r\nBcc: x@y.co", undefined]) {
    const res = await call("POST", `/bookings/${b.id}/document/email`, { to });
    assert.deepEqual([res.status, res.body.field], [400, "to"], String(to));
  }
  assert.equal((await call("POST", `/bookings/${b.id}/document/email`, { to: " levi@example.com " })).status, 200);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, { address: "levi@example.com" });
  assert.match(sent[0].subject, new RegExp(`${b.bookingNumber}.*אולם אור`));
  assert.match(sent[0].text, /משפחת לוי[\s\S]*24\.12\.2026[\s\S]*04-812-3456/);
  assert.equal(sent[0].attachments[0].contentType, "application/pdf");
  assert.match(sent[0].attachments[0].content.toString(), /^%PDF/);
  const { history } = (await call("GET", `/bookings/${b.id}/history`)).body;
  assert.deepEqual([history[0].action, history[0].changes[0].to], ["emailed", "levi@example.com"]);
  app.swap(mail, "sendEmail", async () => { throw new Error("smtp"); });
  assert.equal((await call("POST", `/bookings/${b.id}/document/email`, { to: "levi@example.com" })).body.code, "MAIL_FAILED");
  app.swap(mail, "smtpConfigured", () => false);
  assert.equal((await call("POST", `/bookings/${b.id}/document/email`, { to: "levi@example.com" })).body.code, "MAIL_UNAVAILABLE");
  assert.ok(dana);
});

test("the staff's sheet: what to prepare and when, and nothing about money, at both addresses", async (t) => {
  if (!app.available(t)) return;
  const { dana, call, pages, booking: b } = await startApp();
  const res = await call("GET", `/bookings/${b.id}/production`);
  assert.deepEqual([res.status, res.headers.get("content-type")], [200, "application/pdf"]);
  assert.equal((await bare(dana, `/bookings/${b.id}/production`)).status, 200);
  assert.match(pages[0], /19:00[\s\S]*23:00[\s\S]*מנה<\/td><td class="n q">100[\s\S]*ללא אגוזים/);
  assert.doesNotMatch(pages[0].replace(/<style>[\s\S]*?<\/style>/, ""), MONEY);
  const html = productionHtml({ status: "cancelled", customer: { fullName: "<script>x</script>" }, event: {} });
  assert.ok(html.includes("האירוע בוטל") && html.includes("לא נבחרו פריטים") && !html.includes("<script"));
});
