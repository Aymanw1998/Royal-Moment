// The two addresses: me.<domain> shows everything; the plain one is the same
// system and the same actions, with no money in any answer. What is saved
// there never changes a price: the stored one is kept. The real server on a real test database (helpers/app).
const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const { useApp } = require("./helpers/app");
const { Booking } = require("../Entities/Bookings/booking.model");
const { SettingsModelDef } = require("../Entities/Settings/settings.model");

const app = useApp(test);
const NOW = new Date("2026-12-21T10:00:00Z");
const WITH = "me.royal.example.org", WITHOUT = "royal.example.org";
const MONEY = /price|pricing|amount|balance|payment|paid|income|discount|"vat"|summary|lineTotal/i;

async function startApp() {
  await app.clear();
  const hall = await app.hall();
  await SettingsModelDef.forHall(hall._id).save({ hallPrice: 700000, vat: { rate: 17, included: true } });
  const dana = await app.user({ hallId: hall._id, role: "manager" });
  app.swap(require("../utils/clock"), "now", () => NOW);
  // http.request, because fetch may not send another Host.
  const on = (host) => (method, path, body) => new Promise((resolve, reject) => {
    const { port } = new URL(app.base);
    const data = body === undefined ? null : JSON.stringify(body);
    const req = http.request({ host: "127.0.0.1", port, method, path: "/api" + path, headers: { host, authorization: `Bearer ${dana.token}`, ...(data ? { "content-type": "application/json", "content-length": Buffer.byteLength(data) } : {}) } }, (res) => {
      let text = "";
      res.on("data", (c) => { text += c; });
      res.on("end", () => { let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } resolve({ status: res.statusCode, text, body: json, money: res.headers["x-money"] }); });
    });
    req.on("error", reject);
    req.end(data);
  });
  return { on, withMoney: on(WITH), noMoney: on(WITHOUT) };
}

const event = { typeId: "wedding", date: "2026-12-24", startTime: "19:00", endTime: "23:00" };
const booking = (over = {}) => ({ requestId: "r" + Math.random(), customer: { fullName: "משפחת כהן", phone: "0501234567" }, event,
  foodItems: [{ description: "מנה", quantity: 100, unitPrice: 12000 }, { description: "קינוח", quantity: 100, unitPrice: 3000 }],
  tables: [{ description: "עגול", quantity: 10, unitPrice: 15000 }], extras: [],
  pricing: { hallPrice: 500000, discountType: "amount", discountValue: 10000 }, ...over });
const payment = { paymentDate: "2026-12-20", type: "deposit", method: "cash", amount: 15000 };

test("every answer comes without money there, and with it on me.", async (t) => {
  if (!app.available(t)) return;
  const { on, withMoney, noMoney } = await startApp();
  const b = (await withMoney("POST", "/bookings", booking())).body.booking;
  assert.equal((await withMoney("POST", `/bookings/${b.id}/payments`, payment)).status, 201);
  await withMoney("POST", "/food-items", { description: "מנה", unitPrice: 12000 });
  await withMoney("POST", "/tables", { description: "עגול", unitPrice: 15000 });
  for (const path of ["/bookings", "/bookings/alerts", `/bookings/${b.id}`, `/bookings/${b.bookingNumber}`, "/dashboard", "/food-items", "/tables", "/settings"]) {
    const full = await withMoney("GET", path), bare = await noMoney("GET", path);
    assert.deepEqual([full.status, bare.status], [200, 200], path);
    assert.deepEqual([full.money, bare.money], ["shown", "hidden"], `${path}: the app is told`);
    assert.match(full.text, MONEY, `${path}: me. has it`);
    assert.doesNotMatch(bare.text, MONEY, path);
  }
  for (const host of ["ROYAL.example.org:443", "example.org", "10.0.0.5", "royal.me.example.org", "me-royal.example.org"]) assert.doesNotMatch((await on(host)("GET", "/bookings")).text, MONEY, host);
  for (const host of ["ME.Royal.example.org:443", "localhost:3000", "127.0.0.1"]) assert.match((await on(host)("GET", "/bookings")).text, MONEY, host);
  const seen = (await noMoney("GET", `/bookings/${b.id}`)).body.booking;
  assert.equal(seen.customer.fullName, "משפחת כהן");
  assert.deepEqual(seen.foodItems, [{ description: "מנה", quantity: 100 }, { description: "קינוח", quantity: 100 }]);
  const list = (await noMoney("GET", "/bookings")).body;
  assert.deepEqual([list.total, list.items.length], [1, 1], "the number of rows is not money");
});

test("the document and the payments, which are money, are refused there", async (t) => {
  if (!app.available(t)) return;
  const { withMoney, noMoney } = await startApp();
  const b = (await withMoney("POST", "/bookings", booking())).body.booking;
  for (const [method, path, body] of [["GET", "document"], ["GET", "payments"], ["POST", "payments", payment], ["PUT", "payments/x", payment], ["DELETE", "payments/x"]]) {
    const res = await noMoney(method, `/bookings/${b.id}/${path}`, body);
    assert.deepEqual([res.status, res.body.code], [403, "NO_MONEY_HERE"], `${method} ${path}`);
    assert.match(res.body.message, /[א-ת]/);
    assert.equal(res.money, "hidden");
  }
  assert.deepEqual((await withMoney("GET", `/bookings/${b.id}/payments`)).body.payments, []);
});

test("the payment status cannot be found out by filtering", async (t) => {
  if (!app.available(t)) return;
  const { withMoney, noMoney } = await startApp();
  await withMoney("POST", "/bookings", booking());
  assert.equal((await withMoney("GET", "/bookings?paymentStatus=paid")).body.total, 0);
  assert.equal((await noMoney("GET", "/bookings?paymentStatus=paid")).body.total, 1);
});

test("a booking edited there keeps every price, and money sent from there is ignored", async (t) => {
  if (!app.available(t)) return;
  const { withMoney, noMoney } = await startApp();
  const b = (await withMoney("POST", "/bookings", booking())).body.booking;
  const seen = (await noMoney("GET", `/bookings/${b.id}`)).body.booking;
  // Another order, a quantity and a corrected name; no prices, as that screen has none.
  const saved = await noMoney("PUT", `/bookings/${b.id}`, { ...seen, baseVersion: seen.updatedAt, customer: { ...seen.customer, fullName: "משפחת לוי" },
    foodItems: [{ description: "קינוח", quantity: 100 }, { description: "מנה", quantity: 120 }], tables: [{ description: "עגול גדול", quantity: 10 }] });
  assert.equal(saved.status, 200, saved.text);
  assert.doesNotMatch(saved.text, MONEY);
  let full = (await withMoney("GET", `/bookings/${b.id}`)).body.booking;
  assert.equal(full.customer.fullName, "משפחת לוי");
  assert.deepEqual(full.foodItems.map((l) => [l.description, l.quantity, l.unitPrice]), [["קינוח", 100, 3000], ["מנה", 120, 12000]]);
  assert.deepEqual(full.tables.map((l) => [l.description, l.unitPrice]), [["עגול גדול", 15000]], "a corrected name keeps its price");
  assert.deepEqual([full.pricing.hallPrice, full.pricing.discountValue], [500000, 10000]);
  assert.equal(full.summary.total, 500000 + 100 * 3000 + 120 * 12000 + 10 * 15000 - 10000);
  const forced = await noMoney("PUT", `/bookings/${b.id}`, { ...booking(), foodItems: [{ description: "מנה", quantity: 120, unitPrice: 1 }], pricing: { hallPrice: 1, discountType: "none" }, baseVersion: full.updatedAt });
  assert.equal(forced.status, 200, forced.text);
  full = (await withMoney("GET", `/bookings/${b.id}`)).body.booking;
  assert.deepEqual([full.foodItems[0].unitPrice, full.pricing.hallPrice, full.pricing.discountValue], [12000, 500000, 10000]);
});

test("a new booking there takes its prices from the settings and the catalog", async (t) => {
  if (!app.available(t)) return;
  const { withMoney, noMoney } = await startApp();
  const food = (await withMoney("POST", "/food-items", { description: "בשר", unitPrice: 9000 })).body.item;
  await withMoney("POST", "/tables", { description: "אבירים", unitPrice: 20000 });
  const made = await noMoney("POST", "/bookings", { requestId: "n1", customer: booking().customer, event,
    foodItems: [{ catalogId: food.id, description: "בשר", quantity: 10 }], tables: [{ description: "אבירים", quantity: 2 }], extras: [{ description: "זיקוקים", quantity: 1 }] });
  assert.equal(made.status, 201, made.text);
  assert.doesNotMatch(made.text, MONEY);
  const full = (await withMoney("GET", `/bookings/${made.body.booking.id}`)).body.booking;
  assert.deepEqual([full.pricing.hallPrice, full.foodItems[0].unitPrice, full.tables[0].unitPrice, full.extras[0].unitPrice], [700000, 9000, 20000, 0]);
});

test("status, cancel, the catalog and the settings work there and change no price", async (t) => {
  if (!app.available(t)) return;
  const { withMoney, noMoney } = await startApp();
  const b = (await withMoney("POST", "/bookings", booking())).body.booking;
  assert.equal((await noMoney("PUT", `/bookings/${b.id}/status`, { status: "draft" })).status, 200);
  assert.equal((await withMoney("GET", `/bookings/${b.id}`)).body.booking.summary.total, b.summary.total);
  await withMoney("POST", `/bookings/${b.id}/payments`, payment);
  assert.equal((await noMoney("POST", `/bookings/${b.id}/cancel`, { reason: "x", retainedAmount: 1 })).status, 200);
  assert.equal((await Booking.findById(b.id).lean()).cancellation.retainedAmount, 15000, "the default: what was paid");

  const food = (await withMoney("POST", "/food-items", { description: "בשר", unitPrice: 9000 })).body.item;
  const renamed = await noMoney("PUT", `/food-items/${food.id}`, { description: "בשר בקר", baseVersion: food.updatedAt });
  assert.equal(renamed.status, 200, renamed.text);
  assert.equal((await noMoney("POST", "/food-items", { description: "דג" })).status, 201);
  assert.deepEqual((await withMoney("GET", "/food-items")).body.items.map((i) => [i.description, i.unitPrice]), [["בשר בקר", 9000], ["דג", 0]]);

  assert.equal((await noMoney("PUT", "/settings", { hallPrice: 1, vat: { rate: 0 }, reminders: { daysBefore: [3] } })).status, 200);
  const { settings } = (await withMoney("GET", "/settings")).body;
  assert.deepEqual([settings.hallPrice, settings.vat.rate, settings.reminders.daysBefore], [700000, 17, [3]]);
});

test("an item replaced by another of the catalog gets the catalog's price, not the old item's", async (t) => {
  if (!app.available(t)) return;
  const { withMoney, noMoney } = await startApp();
  const b = (await withMoney("POST", "/bookings", booking())).body.booking;
  await withMoney("POST", "/tables", { description: "אבירים", unitPrice: 20000 });
  const res = await noMoney("PUT", `/bookings/${b.id}`, { tables: [{ description: "אבירים", quantity: 10 }], baseVersion: b.updatedAt });
  assert.equal(res.status, 200, res.text);
  assert.equal((await withMoney("GET", `/bookings/${b.id}`)).body.booking.tables[0].unitPrice, 20000);
});
