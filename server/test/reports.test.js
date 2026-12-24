// The report for a period: money by the payments' dates, events by their own
// dates; on screen and as an Excel file, at the address with money only.
const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const zlib = require("node:zlib");
const { useApp } = require("./helpers/app");
const { buildReport } = require("../services/report");
const { xlsx } = require("../services/xlsx");

const app = useApp(test);
const booking = (id, over = {}) => ({ _id: id, bookingNumber: 100000 + Number(id), status: "approved", customer: { fullName: "לקוח " + id }, event: { typeName: "חתונה", date: "2026-12-10" }, summary: { total: 100000, vat: 15254 }, ...over });
const pay = (bookingId, paymentDate, amount, over = {}) => ({ _id: bookingId + paymentDate, bookingId, paymentDate, amount, type: "deposit", method: "cash", ...over });
const PERIOD = { from: "2026-12-01", to: "2026-12-31" };

test("money by the payment's date, events by the event's date; drafts and cancelled are only counted", () => {
  const r = buildReport({ ...PERIOD, bookings: [
    booking("1"), booking("2", { event: { typeName: "ברית", date: "2027-01-05" } }),
    booking("3", { status: "draft" }), booking("4", { status: "cancelled" }), booking("5", { event: { typeName: "ברית", date: "2026-12-31" }, status: "completed" }),
  ], payments: [
    pay("1", "2026-11-30", 30000), pay("1", "2026-12-01", 20000), pay("2", "2026-12-31", 40000, { method: "bit" }),
    pay("4", "2026-12-05", 5000, { type: "refund" }), pay("5", "2026-12-06", 120000), pay("9", "2026-12-06", 999),
  ] });
  assert.deepEqual([r.income.received, r.income.refunds, r.income.net], [180000, 5000, 175000]);
  assert.deepEqual(r.income.byMethod, [{ key: "cash", amount: 135000 }, { key: "bit", amount: 40000 }]);
  assert.deepEqual(r.events.map((e) => [e.bookingNumber, e.paid, e.balance]), [[100001, 50000, 50000], [100005, 120000, -20000]]);
  assert.deepEqual(r.totals, { events: 2, total: 200000, vat: 30508, paid: 170000, balance: 50000, drafts: 1, cancelled: 1 });
  assert.deepEqual(r.byType.map((t) => [t.key, t.count]), [["חתונה", 1], ["ברית", 1]]);
});

// Reads the parts back through the ZIP's own directory.
function unzip(file) {
  const end = file.length - 22, out = {};
  assert.equal(file.readUInt32LE(end), 0x06054b50);
  let at = file.readUInt32LE(end + 16);
  for (let i = 0; i < file.readUInt16LE(end + 10); i++) {
    const size = file.readUInt32LE(at + 20), n = file.readUInt16LE(at + 28), local = file.readUInt32LE(at + 42);
    const name = file.subarray(at + 46, at + 46 + n).toString();
    const start = local + 30 + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28);
    out[name] = zlib.inflateRawSync(file.subarray(start, start + size)).toString();
    at += 46 + n + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32);
  }
  return out;
}

test("xlsx: money in shekels, dates as dates, and typed text is never a formula", () => {
  const parts = unzip(xlsx([{ name: "א", columns: [{ title: "שם" }, { title: "סכום", type: "money" }, { title: "תאריך", type: "date" }], rows: [["=1+1 <b>\u0001", 12345, "2026-12-24"]] }]));
  const sheet = parts["xl/worksheets/sheet1.xml"];
  assert.ok(sheet.includes('rightToLeft="1"') && !sheet.includes("<f>"));
  assert.ok(sheet.includes('t="inlineStr"><is><t xml:space="preserve">=1+1 &lt;b&gt;</t>'));
  assert.ok(sheet.includes('<c r="B2" s="3"><v>123.45</v></c>') && sheet.includes('<c r="C2" s="4"><v>46380</v></c>'));
});

test("the routes: this hall only, a checked period, the file, and refused at the address without money", async (t) => {
  if (!app.available(t)) return;
  await app.clear();
  app.swap(require("../utils/clock"), "now", () => new Date("2026-12-01T10:00:00Z"));
  const hall = await app.hall(), dana = await app.user({ hallId: hall._id });
  const other = await app.user({ hallId: (await app.hall())._id });
  const made = await app.call("POST", "/api/bookings", { as: dana, body: { requestId: "r", customer: { fullName: "לוי", phone: "0501234567" }, event: { typeId: "wedding", date: "2026-12-24", startTime: "19:00", endTime: "23:00" }, foodItems: [], tables: [], extras: [], pricing: { hallPrice: 500000 } } });
  assert.equal(made.status, 201);
  const get = (path, as = dana) => app.call("GET", "/api/reports" + path, { as });
  const query = "?from=2026-12-01&to=2026-12-31";
  assert.equal((await get(query)).body.report.totals.total, 500000);
  assert.equal((await get(query, other)).body.report.totals.events, 0);
  for (const [bad, field] of [["", "from"], ["?from=2026-12-01", "to"], ["?from=2026-12-02&to=2026-12-01", "to"], ["?from=x&to=2026-12-01", "from"]]) assert.deepEqual([(await get(bad)).status, (await get(bad)).body.field], [400, field], bad);
  const file = await get("/excel" + query);
  assert.match(file.headers.get("content-type"), /spreadsheetml/);
  assert.ok(unzip(file.buffer)["xl/worksheets/sheet2.xml"].includes("לוי"));
  assert.equal((await app.call("GET", "/api/reports" + query)).status, 401);
  for (const path of ["", "/excel"]) {
    const status = await new Promise((resolve, reject) => http.get({ host: "127.0.0.1", port: new URL(app.base).port, path: "/api/reports" + path + query, headers: { host: "royal.example.org", authorization: `Bearer ${dana.token}` } }, (res) => { res.resume(); resolve(res.statusCode); }).on("error", reject));
    assert.equal(status, 403);
  }
});
