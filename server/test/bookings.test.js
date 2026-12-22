// /api/bookings (spec §7 stage 4).
const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const express = require("express");
const { createBookingsRouter } = require("../Entities/Bookings/bookings.route");
const { normalizeBooking, overlaps, canTransition } = require("../services/bookings");
const { memoryBookings, memoryPayments, memorySlots } = require("./helpers/memoryBookings");

const NOW = new Date("2026-12-21T10:00:00Z"); // 12:00 in Israel
const SETTINGS = {
  vat: { rate: 18, included: true },
  eventTypes: [{ id: "wedding", name: "חתונה" }, { id: "brit", name: "ברית" }],
};

const full = (over = {}) => ({
  customer: { fullName: "משפחת כהן", phone: "050-1234567", ...(over.customer || {}) },
  event: { typeId: "wedding", date: "2026-12-24", startTime: "19:00", endTime: "23:00", guests: 250, ...(over.event || {}) },
  foodItems: [{ catalogId: "c1", description: "מנה עיקרית", quantity: 250, unitPrice: 12000 }],
  tables: [{ description: "שולחן עגול", quantity: 25, unitPrice: 15000 }],
  extras: [],
  pricing: { discountType: "none", discountValue: 0 },
  ...over.root,
  ...(over.status ? { status: over.status } : {}),
});

async function startApp({ bookings = memoryBookings(), payments = memoryPayments(), holder = null, numbers } = {}) {
  const changes = [];
  const bin = { rows: [], async put(kind, e) { this.rows.push({ kind, ...e }); return "bin1"; }, async drop() {} };
  let n = 0;
  const random = numbers ? () => numbers[n++ % numbers.length] : undefined;
  const router = createBookingsRouter({
    model: bookings, payments, slots: memorySlots(), bin,
    settings: { get: async () => SETTINGS },
    protect: [(req, res, next) => { req.actor = { id: "u1", name: "דנה" }; next(); }],
    notify: (e, id) => changes.push([e, id]),
    holderOf: async () => holder,
    now: () => NOW,
    random,
  });
  const app = express();
  app.use(express.json());
  app.use("/api/bookings", router);
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}/api/bookings`;
  const call = async (method, path = "", body) => {
    const res = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-client-id": "tab1" }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  return { server, call, bookings, payments, changes, bin, router };
}
const create = (call, body, requestId = String(Math.random())) => call("POST", "", { requestId, ...body });

test("overlaps: a later end than start on the next day; touching ends do not overlap", () => {
  const ev = (date, startTime, endTime) => ({ date, startTime, endTime });
  assert.equal(overlaps(ev("2026-12-24", "18:00", "02:00"), ev("2026-12-25", "01:00", "03:00")), true);
  assert.equal(overlaps(ev("2026-12-24", "18:00", "23:00"), ev("2026-12-24", "23:00", "02:00")), false);
  assert.equal(overlaps(ev("2026-12-24", "12:00", "15:00"), ev("2026-12-24", "14:59", "16:00")), true);
  assert.equal(overlaps(ev("2026-12-24", "20:00", "23:00"), ev("2026-12-23", "20:00", "23:00")), false);
});

test("status transitions: draft and approved only (no pending), both to cancelled, cancelled back, never to completed by hand", () => {
  for (const [from, to, ok] of [
    ["draft", "approved", true], ["approved", "draft", true], ["draft", "pending", false], ["approved", "pending", false], ["cancelled", "pending", false],
    ["approved", "cancelled", true], ["cancelled", "approved", true], ["cancelled", "draft", true],
    ["approved", "completed", false], ["completed", "approved", false], ["completed", "cancelled", false],
  ]) assert.equal(canTransition(from, to), ok, `${from}→${to}`);
});

test("normalize: a draft needs name, phone, date and times; a booking needs the type too; no guest count", () => {
  const draft = normalizeBooking({ customer: { fullName: "דנה", phone: "0501234567" }, event: { date: "2026-12-24", startTime: "19:00", endTime: "23:00" } }, { draft: true, settings: SETTINGS });
  assert.equal(draft.ok, true);
  const noGuests = normalizeBooking({ ...full(), event: { ...full().event, guests: undefined } }, { draft: false, settings: SETTINGS });
  assert.equal(noGuests.ok, true, "a booking is saved without a guest count");
  const sent = normalizeBooking(full(), { draft: false, settings: SETTINGS });
  assert.equal("guests" in sent.value.event, false, "a guest count sent anyway is not kept");
  const special = normalizeBooking({ ...full(), event: { ...full().event, specialNotes: "כניסה מהצד" } }, { draft: false, settings: SETTINGS });
  assert.equal("specialNotes" in special.value.event, false, "no special notes");
  for (const [path, value] of [["customer.fullName", ""], ["customer.phone", "12"], ["event.date", "2026-13-01"], ["event.startTime", "25:00"], ["event.typeId", "nope"]]) {
    const body = JSON.parse(JSON.stringify(full()));
    const [a, b] = path.split(".");
    body[a][b] = value;
    const r = normalizeBooking(body, { draft: false, settings: SETTINGS });
    assert.equal(r.ok, false, path); assert.equal(r.field, path); assert.ok(r.message);
  }
  const badLine = normalizeBooking({ ...full(), extras: [{ description: "", quantity: 1, unitPrice: 1 }] }, { draft: false, settings: SETTINGS });
  assert.equal(badLine.field, "extras.0.description");
  const zeroQty = normalizeBooking({ ...full(), extras: [{ description: "x", quantity: 0, unitPrice: 1 }] }, { draft: false, settings: SETTINGS });
  assert.equal(zeroQty.field, "extras.0.quantity");
});

test("create: number, type name, settings snapshot, computed summary; text stored as typed", async () => {
  const { server, call, changes } = await startApp({ numbers: [482913] });
  try {
    const res = await create(call, full({ customer: { notes: "<b>vip</b>" } }));
    assert.equal(res.status, 201);
    const b = res.body.booking;
    assert.equal(b.bookingNumber, 482913);
    assert.equal(b.status, "approved", "not a draft: approved at once");
    assert.equal(b.event.typeName, "חתונה");
    assert.deepEqual(b.pricing, { hallPrice: 0, discountType: "none", discountValue: 0, vatIncluded: true, vatRate: 18 });
    assert.equal(b.terms, undefined, "no fixed texts from the settings");
    assert.equal(b.summary.total, 250 * 12000 + 25 * 15000);
    assert.equal(b.foodItems[0].lineTotal, 3000000);
    assert.equal(b.paymentStatus, "unpaid");
    assert.equal(b.customer.notes, "<b>vip</b>");
    assert.equal(b.createdBy, "u1");
    assert.deepEqual(changes, [["booking", b.id]]);
  } finally { server.close(); }
});

test("create: a taken number is drawn again (up to 5 times); a repeated requestId returns the first booking", async () => {
  const { server, call, bookings } = await startApp({ numbers: [111111, 111111, 222222] });
  try {
    const first = await create(call, full(), "req-1");
    assert.equal(first.body.booking.bookingNumber, 111111);
    const second = await create(call, full({ event: { date: "2026-12-26" } }), "req-2");
    assert.equal(second.body.booking.bookingNumber, 222222);
    const again = await create(call, full(), "req-1");
    assert.equal(again.status, 200);
    assert.equal(again.body.booking.id, first.body.booking.id);
    assert.equal(bookings.docs.length, 2);
  } finally { server.close(); }
});

test("create: overlap is refused with the conflicting booking; cancelled ones free the time", async () => {
  const { server, call } = await startApp();
  try {
    const a = await create(call, full({ event: { startTime: "12:00", endTime: "18:00" } }));
    const clash = await create(call, full({ event: { startTime: "17:00", endTime: "20:00" }, customer: { fullName: "לוי" } }));
    assert.equal(clash.status, 409);
    assert.equal(clash.body.code, "OVERLAP");
    assert.equal(clash.body.conflict.id, a.body.booking.id);
    assert.equal(clash.body.conflict.customerName, "משפחת כהן");
    assert.match(clash.body.message, /חופף/);
    const touching = await create(call, full({ event: { startTime: "18:00", endTime: "21:00" } }));
    assert.equal(touching.status, 201);
    await call("POST", `/${a.body.booking.id}/cancel`, { reason: "דחייה" });
    const now = await create(call, full({ event: { startTime: "13:00", endTime: "15:00" } }));
    assert.equal(now.status, 201);
  } finally { server.close(); }
});

test("two saves for the same evening at once: exactly one wins", async () => {
  const { server, call } = await startApp();
  try {
    const results = await Promise.all([create(call, full()), create(call, full({ customer: { fullName: "לוי" } }))]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  } finally { server.close(); }
});

test("update: recomputes, keeps payments, checks the version and the lock", async () => {
  const { server, call, payments } = await startApp();
  try {
    const b = (await create(call, full())).body.booking;
    payments.docs.push({ _id: "p".repeat(24), bookingId: b.id, paymentNumber: 1, paymentDate: "2026-12-01", amount: 500000, type: "deposit" });
    const body = { ...full(), foodItems: [{ description: "מנה", quantity: 100, unitPrice: 10000 }], tables: [], status: "approved", baseVersion: b.updatedAt };
    const res = await call("PUT", `/${b.id}`, body);
    assert.equal(res.status, 200);
    assert.equal(res.body.booking.summary.total, 1000000);
    assert.equal(res.body.booking.summary.paidNet, 500000);
    assert.equal(res.body.booking.summary.balance, 500000);
    assert.equal(res.body.booking.paymentStatus, "partial");
    assert.equal(res.body.booking.status, "approved");
    assert.equal(res.body.booking.bookingNumber, b.bookingNumber);
    const stale = await call("PUT", `/${b.id}`, body);
    assert.equal(stale.status, 409); assert.equal(stale.body.code, "STALE");
    const clash = (await create(call, full({ event: { date: "2026-12-27" } }))).body.booking;
    const moved = await call("PUT", `/${clash.id}`, { ...full(), baseVersion: clash.updatedAt });
    assert.equal(moved.status, 409); assert.equal(moved.body.code, "OVERLAP");
  } finally { server.close(); }
  const locked = await startApp({ holder: { name: "יוסי" } });
  try {
    const b = (await create(locked.call, full())).body.booking;
    const res = await locked.call("PUT", `/${b.id}`, { ...full(), baseVersion: b.updatedAt });
    assert.equal(res.status, 423);
  } finally { locked.server.close(); }
});

test("a completed or cancelled booking: items, prices, date and times are locked; notes still save", async () => {
  const { server, call, bookings } = await startApp();
  try {
    const b = (await create(call, full())).body.booking;
    Object.assign(bookings.docs[0], { status: "completed" });
    const items = await call("PUT", `/${b.id}`, { ...full(), foodItems: [], baseVersion: b.updatedAt });
    assert.equal(items.status, 409); assert.equal(items.body.code, "LOCKED_FIELDS");
    assert.match(items.body.message, /שהושלם או בוטל/);
    const date = await call("PUT", `/${b.id}`, { ...full({ event: { date: "2026-12-30" } }), baseVersion: b.updatedAt });
    assert.equal(date.body.code, "LOCKED_FIELDS");
    const notes = await call("PUT", `/${b.id}`, { ...full(), root: {}, terms: { notes: "שולם במזומן" }, baseVersion: b.updatedAt });
    assert.equal(notes.status, 200);
    assert.equal(notes.body.booking.terms.notes, "שולם במזומן");
    assert.equal(notes.body.booking.status, "completed");
  } finally { server.close(); }
});

test("status: changes between draft and approved; a draft must be complete to leave draft; never to completed by hand", async () => {
  const { server, call } = await startApp();
  try {
    const d = (await create(call, { draft: true, customer: { fullName: "דנה", phone: "0501234567" }, event: { date: "2026-12-28", startTime: "19:00", endTime: "23:00" } })).body.booking;
    assert.equal(d.status, "draft");
    const incomplete = await call("PUT", `/${d.id}/status`, { status: "approved" });
    assert.equal(incomplete.status, 400); assert.equal(incomplete.body.field, "event.typeId");
    const b = (await create(call, full())).body.booking;
    assert.equal((await call("PUT", `/${b.id}/status`, { status: "draft" })).body.booking.status, "draft");
    assert.equal((await call("PUT", `/${b.id}/status`, { status: "approved" })).body.booking.status, "approved");
    assert.equal((await call("PUT", `/${b.id}/status`, { status: "pending" })).status, 409, "no pending");
    const done = await call("PUT", `/${b.id}/status`, { status: "completed" });
    assert.equal(done.status, 409); assert.equal(done.body.code, "BAD_STATUS");
  } finally { server.close(); }
});

test("cancel: reason, the kept amount (default what was paid), date freed; restoring checks overlap and returns the formula's total", async () => {
  const { server, call, payments } = await startApp();
  try {
    const b = (await create(call, full())).body.booking;
    payments.docs.push({ _id: "q".repeat(24), bookingId: b.id, paymentNumber: 1, paymentDate: "2026-12-01", amount: 300000, type: "deposit" });
    const c = await call("POST", `/${b.id}/cancel`, { reason: "שינוי תוכניות" });
    assert.equal(c.status, 200);
    assert.equal(c.body.booking.status, "cancelled");
    assert.equal(c.body.booking.cancelReason, "שינוי תוכניות");
    assert.equal(c.body.booking.cancellation.retainedAmount, 300000);
    assert.equal(c.body.booking.summary.total, 300000);
    assert.equal(c.body.booking.paymentStatus, "paid");
    const other = (await create(call, full({ customer: { fullName: "לוי" } }))).body.booking;
    const back = await call("PUT", `/${b.id}/status`, { status: "approved" });
    assert.equal(back.status, 409); assert.equal(back.body.code, "OVERLAP");
    await call("POST", `/${other.id}/cancel`, { retainedAmount: 0 });
    const restored = await call("PUT", `/${b.id}/status`, { status: "approved" });
    assert.equal(restored.status, 200);
    assert.equal(restored.body.booking.summary.total, b.summary.total);
    assert.equal(restored.body.booking.cancellation, undefined);
    const bad = await call("POST", `/${other.id}/cancel`, { retainedAmount: -5 });
    assert.equal(bad.status, 409);
  } finally { server.close(); }
});

test("no duplicating: there is no duplicate route", async () => {
  const { server, call, bookings } = await startApp();
  try {
    const b = (await create(call, full())).body.booking;
    const before = bookings.docs.length;
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/bookings/${b.id}/duplicate`, { method: "POST" });
    assert.equal(res.status, 404);
    assert.equal(bookings.docs.length, before, "no new event");
  } finally { server.close(); }
});

test("delete: refused while it has payments; otherwise into the recycle bin, and restore re-checks overlap", async () => {
  const { server, call, payments, bin, router, bookings } = await startApp();
  try {
    const b = (await create(call, full())).body.booking;
    payments.docs.push({ _id: "r".repeat(24), bookingId: b.id, paymentNumber: 1, paymentDate: "2026-12-01", amount: 1, type: "deposit" });
    const refused = await call("DELETE", `/${b.id}`);
    assert.equal(refused.status, 409); assert.equal(refused.body.code, "HAS_PAYMENTS");
    assert.match(refused.body.message, /לבטל/);
    payments.docs.length = 0;
    assert.equal((await call("DELETE", `/${b.id}`)).status, 200);
    assert.equal(bin.rows[0].kind, "booking");
    assert.match(bin.rows[0].label, /משפחת כהן/);
    await create(call, full({ customer: { fullName: "לוי" } }));
    const entry = { refId: b.id, data: bin.rows[0].data };
    const clash = await router.trashHooks.restore(entry);
    assert.equal(clash.ok, false); assert.equal(clash.code, "OVERLAP");
    bookings.docs.length = 0;
    assert.deepEqual(await router.trashHooks.restore(entry), { ok: true });
  } finally { server.close(); }
});

test("list: upcoming vs history, search, filters, sort, pages; past drafts marked", async () => {
  const { server, call, bookings, payments } = await startApp();
  try {
    const mk = (n, date, status, name, phone = "0501111111", balance = 0, paymentStatus = "unpaid") => bookings.docs.push({
      _id: String(n).padStart(24, "0"), bookingNumber: 100000 + n, status, paymentStatus,
      customer: { fullName: name, phone }, event: { date, startTime: "19:00", endTime: "23:00", typeName: "חתונה", guests: 100 },
      summary: { total: 100, paidNet: 0, balance }, createdAt: new Date(1), updatedAt: new Date(1),
    });
    mk(1, "2026-12-24", "approved", "כהן"); mk(2, "2026-12-30", "pending", "לוי", "0529999999", 50, "partial");
    payments.docs.push({ _id: "p".repeat(24), bookingId: String(2).padStart(24, "0"), paymentNumber: 1, paymentDate: "2026-12-01", amount: 50, type: "deposit" });
    mk(3, "2026-12-10", "completed", "מזרחי"); mk(4, "2026-12-26", "cancelled", "פרץ"); mk(5, "2026-12-15", "draft", "אבו");
    const up = await call("GET", "?tab=upcoming");
    assert.deepEqual(up.body.items.map((b) => b.customer.fullName), ["כהן", "לוי"]);
    const hist = await call("GET", "?tab=history");
    assert.deepEqual(hist.body.items.map((b) => b.customer.fullName), ["פרץ", "אבו", "מזרחי"]);
    assert.equal(hist.body.items.find((b) => b.customer.fullName === "אבו").pastDate, true);
    assert.equal((await call("GET", "?tab=upcoming&q=999")).body.items[0].customer.fullName, "לוי");
    assert.equal((await call("GET", "?tab=history&q=100003")).body.items[0].customer.fullName, "מזרחי");
    assert.equal((await call("GET", "?tab=upcoming&paymentStatus=partial")).body.total, 1);
    assert.equal((await call("GET", "?tab=history&status=cancelled")).body.total, 1);
    assert.equal((await call("GET", "?tab=upcoming&from=2026-12-25&to=2026-12-31")).body.total, 1);
    assert.deepEqual((await call("GET", "?tab=upcoming&sort=-date")).body.items.map((b) => b.bookingNumber), [100002, 100001]);
    const page = await call("GET", "?tab=history&pageSize=2&page=2");
    assert.deepEqual([page.body.total, page.body.items.length, page.body.page], [3, 1, 2]);
    assert.equal((await call("GET", "?tab=upcoming&from=bad")).status, 400);
  } finally { server.close(); }
});

test("list: the counts for the whole system, whatever the tab or filters: future events (approved, drafts) and events not paid in full", async () => {
  const { server, call, bookings } = await startApp();
  try {
    const mk = (n, date, status) => bookings.docs.push({
      _id: String(n).padStart(24, "0"), bookingNumber: 100000 + n, status, customer: { fullName: "x" + n, phone: "0501111111" },
      event: { date, startTime: "19:00", endTime: "23:00", typeName: "חתונה", guests: 100 }, summary: { total: 100000 }, createdAt: new Date(1), updatedAt: new Date(1),
    });
    mk(1, "2026-12-24", "approved"); mk(2, "2026-12-30", "pending"); mk(3, "2026-12-28", "draft");
    mk(4, "2026-12-10", "completed"); mk(5, "2026-12-26", "cancelled"); mk(6, "2026-12-15", "draft");
    const want = { upcoming: 3, approved: 2, drafts: 1, notPaid: 3 };
    assert.deepEqual((await call("GET", "?tab=upcoming")).body.counts, want);
    assert.deepEqual((await call("GET", "?tab=history&status=cancelled&q=zzz")).body.counts, want);
  } finally { server.close(); }
});

test("get: the booking with its payments; unknown → 404", async () => {
  const { server, call, payments } = await startApp();
  try {
    const b = (await create(call, full())).body.booking;
    payments.docs.push({ _id: "s".repeat(24), bookingId: b.id, paymentNumber: 1, paymentDate: "2026-12-01", amount: 10, type: "deposit" });
    const res = await call("GET", `/${b.id}`);
    assert.equal(res.body.booking.id, b.id);
    assert.equal(res.body.payments.length, 1);
    assert.equal((await call("GET", `/${"f".repeat(24)}`)).status, 404);
    assert.equal((await call("GET", "/nope")).status, 404);
  } finally { server.close(); }
});

test("paid and balance always come from the recorded payments, even when a stored summary is out of date", async () => {
  const bookings = memoryBookings([{ bookingNumber: 481201, status: "approved", customer: { fullName: "משפחת כהן", phone: "0500000000" },
    event: { date: "2027-01-10", startTime: "19:00", endTime: "23:00" }, summary: { total: 4500000, balance: 2500000 } }]);
  const id = bookings.docs[0]._id;
  const payments = memoryPayments([
    { bookingId: id, paymentNumber: 1, paymentDate: "2026-12-02", amount: 2000000, type: "deposit" },
    { bookingId: id, paymentNumber: 2, paymentDate: "2026-12-10", amount: 500000, type: "partial" },
    { bookingId: id, paymentNumber: 3, paymentDate: "2026-12-11", amount: 100000, type: "refund" },
  ]);
  const { server, call } = await startApp({ bookings, payments });
  try {
    for (const b of [(await call("GET", "?tab=upcoming")).body.items[0], (await call("GET", "/481201")).body.booking]) {
      assert.equal(b.summary.total, 4500000);
      assert.equal(b.summary.paidNet, 2400000);
      assert.equal(b.summary.balance, 2100000);
      assert.equal(b.paymentStatus, "partial");
    }
    assert.equal((await call("GET", "?tab=upcoming&paymentStatus=partial")).body.total, 1);
  } finally { server.close(); }
});

test("a new booking takes the hall's base price from the settings unless the form sends one", async () => {
  SETTINGS.hallPrice = 1000000;
  const { server, call } = await startApp({ numbers: [333333, 444444] });
  try {
    const plain = full({ root: { foodItems: [], tables: [] } });
    const a = (await create(call, plain)).body.booking;
    assert.equal(a.pricing.hallPrice, 1000000);
    assert.equal(a.summary.hallTotal, 1000000);
    assert.equal(a.summary.total, 1000000);
    const b = (await create(call, { ...plain, event: { ...plain.event, date: "2026-12-28" }, pricing: { ...plain.pricing, hallPrice: 250000 } })).body.booking;
    assert.equal(b.summary.total, 250000);
    assert.equal((await create(call, { ...plain, event: { ...plain.event, date: "2026-12-29" }, pricing: { ...plain.pricing, hallPrice: -5 } })).status, 400);
  } finally { delete SETTINGS.hallPrice; server.close(); }
});

test("get: a booking can also be read by its booking number (the screens' address)", async () => {
  const { server, call } = await startApp();
  try {
    const b = (await create(call, full())).body.booking;
    const res = await call("GET", "/" + b.bookingNumber);
    assert.equal(res.status, 200);
    assert.equal(res.body.booking.id, b.id);
    const other = b.bookingNumber === 999999 ? 100000 : b.bookingNumber + 1;
    assert.equal((await call("GET", "/" + other)).status, 404);
    // Writes still need the booking's id.
    assert.equal((await call("PUT", "/" + b.bookingNumber + "/status", { status: "approved", baseVersion: b.updatedAt })).status, 404);
  } finally { server.close(); }
});

test("the completion job: a pending booking becomes approved; approved ones whose end passed become completed; nothing else changes", async () => {
  const { completeFinished, toClient } = require("../services/bookings");
  assert.equal(toClient({ _id: "x", status: "pending", event: {} }).status, "approved", "an old pending one is shown approved");
  const bookings = memoryBookings([
    { bookingNumber: 1, status: "approved", event: { date: "2026-12-20", startTime: "19:00", endTime: "23:00" } },
    { bookingNumber: 2, status: "approved", event: { date: "2026-12-21", startTime: "08:00", endTime: "02:00" } },
    { bookingNumber: 3, status: "pending", event: { date: "2026-12-19", startTime: "19:00", endTime: "23:00" } },
    { bookingNumber: 4, status: "approved", event: { date: "2026-12-20", startTime: "22:00", endTime: "11:30" } },
    { bookingNumber: 5, status: "pending", event: { date: "2027-01-10", startTime: "19:00", endTime: "23:00" } },
    { bookingNumber: 6, status: "draft", event: { date: "2026-12-19", startTime: "19:00", endTime: "23:00" } },
  ]);
  const count = await completeFinished({ model: bookings, now: () => NOW, holderOf: async () => null, notify: () => {} });
  assert.equal(count, 4);
  assert.deepEqual(bookings.docs.map((d) => d.status), ["completed", "approved", "completed", "completed", "approved", "draft"]);
});

const payment = { paymentDate: "2026-12-20", type: "deposit", method: "cash", amount: 15000 };

test("payments update the balance, preserve numbering and respect cancellation", async (t) => {
  const { server, call } = await startApp();
  t.after(() => server.close());
  const b = (await create(call, full())).body.booking;
  const path = "/" + b.id + "/payments";
  for (const patch of [{ amount: 0 }, { paymentDate: "2026-15-99" }, { method: "no" }, { method: "check" }, { method: "other" }, { type: "no" }]) {
    assert.equal((await call("POST", path, { ...payment, ...patch })).status, 400);
  }
  const responses = await Promise.all([call("POST", path, payment), call("POST", path, payment)]);
  assert.deepEqual(responses.map((r) => r.body.payment.paymentNumber).sort(), [1, 2]);
  const { payments } = (await call("GET", path)).body;
  const second = path + "/" + payments[1].id;
  assert.equal((await call("PUT", second, { amount: 10000 })).body.booking.summary.paidNet, 25000);
  assert.equal((await call("DELETE", second)).body.booking.summary.paidNet, 15000);
  const third = await call("POST", path, payment);
  assert.equal(third.body.payment.paymentNumber, 3);
  assert.equal(third.body.booking.summary.balance, b.summary.total - 30000);
  const bit = await call("POST", path, { ...payment, method: "bit" });
  assert.equal(bit.status, 201);
  await call("DELETE", path + "/" + bit.body.payment.id);
  await call("POST", "/" + b.id + "/cancel", { retainedAmount: 0 });
  assert.equal((await call("POST", path, payment)).body.code, "REFUND_ONLY");
  const refund = await call("POST", path, { ...payment, type: "refund" });
  assert.equal(refund.body.booking.paymentStatus, "refund_due");
  assert.equal(refund.body.booking.summary.paidNet, 15000);
  assert.equal((await call("POST", "/" + "f".repeat(24) + "/payments", payment)).status, 404);
});

test("payment writes honor edit locks and undo a payment after a failed version check", async (t) => {
  const locked = await startApp({ holder: { name: "דנה" } });
  t.after(() => locked.server.close());
  const b = (await create(locked.call, full())).body.booking;
  assert.equal((await locked.call("POST", "/" + b.id + "/payments", payment)).status, 423);
  const { server, call, bookings, payments } = await startApp();
  t.after(() => server.close());
  const other = (await create(call, full())).body.booking;
  bookings.replace = async () => null;
  assert.equal((await call("POST", "/" + other.id + "/payments", payment)).status, 409);
  assert.equal(payments.docs.length, 0);
});

test("alerts (the bell): the next 3 events, and past events not paid in full until they are", async () => {
  const ev = (date) => ({ date, startTime: "19:00", endTime: "23:00" });
  const row = (bookingNumber, status, date, total, fullName = "לקוח " + bookingNumber) =>
    ({ bookingNumber, status, customer: { fullName, phone: "0500000000" }, event: ev(date), summary: { total } });
  const bookings = memoryBookings([
    row(100001, "approved", "2026-12-30", 100000), row(100002, "pending", "2026-12-24", 100000),
    row(100003, "draft", "2026-12-22", 100000), row(100004, "approved", "2027-01-05", 100000),
    row(100005, "approved", "2027-02-01", 100000), row(100006, "cancelled", "2026-12-23", 100000),
    row(200001, "completed", "2026-12-01", 500000), row(200002, "completed", "2026-11-20", 300000),
    row(200003, "approved", "2026-12-10", 200000), row(200004, "cancelled", "2026-12-05", 100000),
    row(200005, "completed", "2026-12-15", 0),
  ]);
  const idOf = (n) => bookings.docs.find((b) => b.bookingNumber === n)._id;
  const payments = memoryPayments([
    { bookingId: idOf(200001), paymentNumber: 1, paymentDate: "2026-12-01", amount: 200000, type: "deposit" },
    { bookingId: idOf(200002), paymentNumber: 1, paymentDate: "2026-11-20", amount: 300000, type: "deposit" },
  ]);
  const { server, call } = await startApp({ bookings, payments });
  try {
    const res = await call("GET", "/alerts");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.upcoming.map((b) => b.bookingNumber), [100003, 100002, 100001]);
    assert.deepEqual(Object.keys(res.body.upcoming[0]).sort(), ["bookingNumber", "customerName", "date", "endTime", "id", "startTime", "status", "typeName"]);
    assert.deepEqual(res.body.unpaid.map((b) => [b.bookingNumber, b.balance]), [[200003, 200000], [200001, 300000]]);
    // paying the rest makes the warning go away
    payments.docs.push({ _id: "p9", bookingId: idOf(200001), paymentNumber: 2, paymentDate: "2026-12-21", amount: 300000, type: "final" });
    assert.deepEqual((await call("GET", "/alerts")).body.unpaid.map((b) => b.bookingNumber), [200003]);
  } finally { server.close(); }
});

test("a date or start time that has passed is refused, also for a draft; an old event can still be edited", async () => {
  const bookings = memoryBookings([{ bookingNumber: 777001, status: "approved", customer: { fullName: "ישן", phone: "0500000000" },
    event: { typeId: "wedding", typeName: "חתונה", date: "2026-12-01", startTime: "19:00", endTime: "23:00", guests: 100 },
    foodItems: [], tables: [], extras: [], pricing: { discountType: "none", discountValue: 0 }, summary: { total: 0 }, updatedAt: "2026-12-01T10:00:00.000Z" }]);
  const { server, call } = await startApp({ bookings, numbers: [555001, 555002, 555003] });
  try {
    const at = (date, startTime = "19:00", endTime = "23:00") => full({ event: { date, startTime, endTime } });
    const yesterday = await create(call, at("2026-12-20"));
    assert.equal(yesterday.status, 400);
    assert.equal(yesterday.body.field, "event.date");
    assert.match(yesterday.body.message, /כבר עבר/);
    assert.equal((await create(call, { ...at("2026-12-20"), draft: true })).body.field, "event.date");
    const earlierToday = await create(call, at("2026-12-21", "11:00", "13:00")); // it is 12:00 in Israel
    assert.equal(earlierToday.body.field, "event.startTime");
    for (const [start, end] of [["18:00", "18:00"], ["18:00", "17:00"], ["18:00", "02:00"]]) {
      const res = await create(call, at("2026-12-28", start, end));
      assert.equal(res.body.field, "event.endTime", start + "–" + end);
      assert.match(res.body.message, /אחרי שעת ההתחלה/);
    }
    assert.equal((await create(call, at("2047-01-01"))).body.field, "event.date");
    assert.equal((await create(call, at("2026-12-21", "18:00", "23:00"))).status, 201, "later today is fine");

    const old = bookings.docs[0];
    const notes = await call("PUT", "/" + old._id, { ...full({ event: old.event }), baseVersion: old.updatedAt, terms: { notes: "סגירת חשבון" } });
    assert.equal(notes.status, 200, "the date did not change, so it is not checked");
    const moved = await call("PUT", "/" + old._id, { ...full({ event: { ...old.event, date: "2026-12-02" } }), baseVersion: notes.body.booking.updatedAt });
    assert.equal(moved.body.field, "event.date");
  } finally { server.close(); }
});

test("the customer's phones: Israeli numbers only - a mobile, 07X or a landline, written any usual way", () => {
  const withPhone = (phone, phone2) => normalizeBooking({ customer: { fullName: "דנה", phone, ...(phone2 !== undefined ? { phone2 } : {}) }, event: { date: "2026-12-24", startTime: "19:00", endTime: "23:00" } }, { draft: true, settings: SETTINGS });
  for (const [given, stored] of [["050-123-4567", "0501234567"], ["+972 4 812 3456", "048123456"], ["00972-77-1234567", "0771234567"], ["\u200e02-6234567", "026234567"]]) {
    const r = withPhone(given);
    assert.equal(r.ok, true, given);
    assert.equal(r.value.customer.phone, stored, given);
  }
  for (const bad of ["01-1234567", "0612345678", "050-12345678", "12345", "abc"]) {
    const r = withPhone(bad);
    assert.equal(r.ok, false, bad);
    assert.equal(r.field, "customer.phone");
    assert.equal(r.message, "מספר טלפון לא תקין, למשל 050-1234567 או 04-1234567");
  }
  assert.equal(withPhone("0501234567", "1").field, "customer.phone2");
  assert.equal(withPhone("0501234567", "").ok, true, "the second phone may stay empty");
});
