// The dashboard (dashboard.controller) + /api/dashboard: the home page's numbers, calendar and upcoming events.
const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const express = require("express");
const { buildDashboard } = require("../Entities/Dashboard/dashboard.controller");
const { createDashboardRouter } = require("../Entities/Dashboard/dashboard.route");

// 2026-12-21 12:00 in Israel.
const NOW = new Date("2026-12-21T10:00:00Z");
let n = 0;
const booking = (date, extra = {}) => ({
  _id: `b${++n}`,
  bookingNumber: 100000 + n,
  status: "approved",
  customer: { fullName: `לקוח ${n}` },
  event: { date, startTime: "19:00", endTime: "23:00", typeName: "חתונה", guests: 200 },
  summary: { total: 1000000, balance: 0 },
  ...extra,
  event: { date, startTime: "19:00", endTime: "23:00", typeName: "חתונה", guests: 200, ...(extra.event || {}) },
});
const payment = (bookingId, paymentDate, amount, type = "partial") => ({ _id: `p${++n}`, bookingId, paymentDate, amount, type });
const build = (bookings, payments = [], month) => buildDashboard({ bookings, payments, month, now: NOW });

test("events this month: this month in Israel, not cancelled, not deleted", () => {
  const d = build([
    booking("2026-12-05"), booking("2026-12-30", { status: "draft" }), booking("2026-12-10", { status: "completed" }),
    booking("2026-12-12", { status: "cancelled" }), booking("2026-12-13", { deletedAt: new Date() }), booking("2027-01-02"),
  ]);
  assert.equal(d.cards.eventsThisMonth, 3);
  assert.equal(d.month, "2026-12");
  assert.equal(d.today, "2026-12-21");
});

test("the month follows Israel: 23:30 UTC on 31 December is already January", () => {
  const d = buildDashboard({ bookings: [booking("2027-01-03"), booking("2026-12-31")], payments: [], now: new Date("2026-12-31T23:30:00Z") });
  assert.equal(d.month, "2027-01");
  assert.equal(d.cards.eventsThisMonth, 1);
});

test("upcoming: takes time (draft, pending, approved) and has not ended; across midnight counts until it ends", () => {
  const d = build([
    booking("2026-12-21", { event: { startTime: "10:00", endTime: "11:00" } }), // ended this morning
    booking("2026-12-21", { event: { startTime: "20:00", endTime: "02:00" } }), // tonight
    booking("2026-12-25", { status: "pending" }), booking("2026-12-26", { status: "draft" }),
    booking("2026-12-27", { status: "cancelled" }), booking("2026-12-28", { status: "completed" }),
    booking("2026-12-29", { deletedAt: "x" }),
  ]);
  assert.equal(d.cards.upcomingEvents, 3);
  assert.deepEqual(d.upcoming.map((i) => i.date), ["2026-12-21", "2026-12-25", "2026-12-26"]);

  const overnight = buildDashboard({ bookings: [booking("2026-12-31", { event: { startTime: "20:00", endTime: "02:00" } })], payments: [], now: new Date("2026-12-31T23:00:00Z") });
  assert.equal(overnight.cards.upcomingEvents, 1, "01:00 on 1 January: the event of the 31st is still on");
});

test("upcoming lists at most six, by start", () => {
  const bookings = ["2027-01-09", "2027-01-02", "2027-01-05", "2027-01-03", "2027-01-08", "2027-01-04", "2027-01-07"].map((d) => booking(d));
  const d = build(bookings);
  assert.equal(d.cards.upcomingEvents, 7);
  assert.deepEqual(d.upcoming.map((i) => i.date), ["2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05", "2027-01-07", "2027-01-08"]);
});

test("income this month: payments by payment date, refunds subtract, deleted bookings do not count", () => {
  const a = booking("2027-03-01");
  const gone = booking("2027-03-02", { deletedAt: "x" });
  const d = build([a, gone], [
    payment(a._id, "2026-12-01", 300000, "deposit"), payment(a._id, "2026-12-20", 200000, "partial"),
    payment(a._id, "2026-12-21", 50000, "refund"), payment(a._id, "2026-11-30", 999999, "final"),
    payment(gone._id, "2026-12-10", 777700, "deposit"),
  ]);
  assert.equal(d.cards.incomeThisMonth, 450000);
});

test("open balances: positive balances of bookings not deleted, cancelled included", () => {
  const d = build([
    booking("2027-01-01", { summary: { balance: 120000 } }),
    booking("2026-11-01", { status: "cancelled", summary: { balance: 30000 } }),
    booking("2026-10-01", { status: "completed", summary: { balance: -5000 } }),
    booking("2026-10-02", { deletedAt: "x", summary: { balance: 999900 } }),
    booking("2026-10-03", { summary: {} }),
  ]);
  assert.equal(d.cards.openBalances, 150000);
});

test("calendar: the requested month, not cancelled, by date and start; items carry what the page shows", () => {
  const d = build([
    booking("2027-01-10", { event: { startTime: "20:00" } }), booking("2027-01-10", { event: { startTime: "12:00" } }),
    booking("2027-01-03", { status: "cancelled" }), booking("2026-12-31"),
  ], [], "2027-01");
  assert.equal(d.month, "2027-01");
  assert.deepEqual(d.calendar.map((i) => `${i.date} ${i.startTime}`), ["2027-01-10 12:00", "2027-01-10 20:00"]);
  assert.deepEqual(Object.keys(d.calendar[0]).sort(), ["bookingNumber", "customerName", "date", "endTime", "eventType", "id", "startTime", "status"]);
});

test("a busy day: six events on one date are all in the calendar", () => {
  const d = build(Array.from({ length: 6 }, (_, i) => booking("2026-12-24", { event: { startTime: `1${i}:00`, endTime: `1${i}:30` } })));
  assert.equal(d.calendar.length, 6);
});

async function startApp({ signedIn = true, bookings = [], payments = [] } = {}) {
  const protect = [(req, res, next) => (signedIn ? (req.actor = { id: "u1" }, next()) : res.status(401).json({ ok: false, code: "NO_TOKEN" }))];
  const app = express();
  app.use("/api/dashboard", createDashboardRouter({
    bookings: { listActive: async () => bookings }, payments: { listActive: async () => payments }, protect, now: () => NOW,
  }));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/dashboard`;
  const get = async (q = "") => { const res = await fetch(base + q); return { status: res.status, body: await res.json() }; };
  return { server, get };
}

test("GET /api/dashboard: signed in only; this month by default; a bad month is refused", async () => {
  const { server, get } = await startApp({ bookings: [booking("2026-12-24")] });
  try {
    const ok = await get();
    assert.equal(ok.status, 200);
    assert.equal(ok.body.dashboard.month, "2026-12");
    assert.equal(ok.body.dashboard.calendar.length, 1);
    assert.equal((await get("?month=2027-02")).body.dashboard.month, "2027-02");
    for (const bad of ["2026-13", "26-12", "x", "2026-1"]) {
      const res = await get(`?month=${bad}`);
      assert.deepEqual([res.status, res.body.code, res.body.message], [400, "INVALID_MONTH", "חודש לא תקין"], bad);
    }
  } finally { server.close(); }
  const out = await startApp({ signedIn: false });
  try { assert.equal((await out.get()).status, 401); } finally { out.server.close(); }
});

test("income: a payment date stored as a Date or an ISO time counts in its Israel month", () => {
  const b = booking("2026-12-30");
  const d = build([b], [
    payment(b._id, new Date("2026-11-30T22:30:00Z"), 1000, "deposit"), // 00:30 on 1.12 in Israel
    payment(b._id, "2026-11-30T22:30:00.000Z", 2000, "partial"),
    payment(b._id, new Date("2026-11-30T12:00:00Z"), 4000, "partial"), // still November
  ]);
  assert.equal(d.cards.incomeThisMonth, 3000);
});
