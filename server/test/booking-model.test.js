// The bookings and payments models on a real MongoDB
// (Entities/Bookings/booking.model.js, Entities/Payments/payment.model.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const { useTestDb } = require("./helpers/testDb");
const { BookingModelDef } = require("../Entities/Bookings/booking.model");
const { PaymentModelDef } = require("../Entities/Payments/payment.model");

const db = useTestDb(test);
const A = "a".repeat(24), B = "b".repeat(24);
const event = { typeId: "wedding", typeName: "חתונה", date: "2027-01-10", startTime: "19:00", endTime: "23:00" };
const booking = (over = {}) => ({
  bookingNumber: 111111, requestId: "r-1", status: "approved",
  customer: { fullName: "דנה", phone: "0501234567", phone2: "", address: "", email: "", notes: "" },
  event, pricing: { hallPrice: 100, discountType: "none", discountValue: 0, vatIncluded: true, vatRate: 18 },
  foodItems: [{ description: "בשר", quantity: 2, unitPrice: 50, lineTotal: 100, catalogId: "c".repeat(24) }], tables: [], extras: [],
  terms: { notes: "", dealTerms: "", paymentTerms: "", cancellationTerms: "" },
  summary: { hallTotal: 100, foodTotal: 100, tablesTotal: 0, extrasTotal: 0, subtotal: 200, discount: 0, afterDiscount: 200, beforeVat: 169, vat: 31, total: 200, deposits: 0, otherPayments: 0, refunds: 0, paidNet: 0, balance: 200 },
  paymentStatus: "unpaid", createdAt: new Date(), createdBy: "u1", updatedAt: new Date(), updatedBy: "u1", updatedByName: "דנה", ...over,
});

test.before(async () => {
  await BookingModelDef.ensureIndexes().catch(() => {});
  await PaymentModelDef.ensureIndexes().catch(() => {});
});

test("a booking is stored whole (its lines, prices, summary, signature); unknown fields are not; the hall is stamped", async (t) => {
  if (!db.available(t)) return;
  const made = await BookingModelDef.forHall(A).create({ ...booking(), signature: { method: "screen", image: "data:x", signerName: "דנה", date: "2027-01-01", signedAt: "2027-01-01T10:00:00.000Z", signedBy: "u1" }, hacker: 1, customer: { ...booking().customer, evil: 1 } });
  assert.equal(typeof made._id, "string");
  assert.equal(made.hallId, A);
  assert.equal(made.foodItems[0].lineTotal, 100);
  assert.equal(made.foodItems[0].catalogId, "c".repeat(24));
  assert.equal("_id" in made.foodItems[0], false, "lines carry no ids of their own");
  assert.equal(made.summary.balance, 200);
  assert.equal(made.signature.signerName, "דנה");
  assert.equal("hacker" in made, false);
  assert.equal("evil" in made.customer, false);
  await assert.rejects(BookingModelDef.forHall(A).create({ ...booking({ bookingNumber: 2, requestId: "r-2" }), status: "lost" }), /status/);
});

test("each hall sees only its own: ids, numbers, request ids and the overlap check", async (t) => {
  if (!db.available(t)) return;
  await db.clear();
  const a = BookingModelDef.forHall(A), b = BookingModelDef.forHall(B);
  const inA = await a.create(booking());
  assert.equal((await a.list()).length, 1);
  assert.equal((await b.list()).length, 0);
  assert.equal(await b.findById(inA._id), null);
  assert.equal(await b.findByNumber(111111), null);
  assert.equal((await a.findByNumber("111111"))._id, inA._id);
  assert.equal(await b.findByRequestId("r-1"), null);
  assert.equal((await a.findByRequestId("r-1"))._id, inA._id);
  assert.deepEqual(await b.takingTime(["2027-01-10"]), []);
  assert.equal((await a.takingTime(["2027-01-10"])).length, 1);
  assert.equal((await a.takingTime(["2027-01-10"], inA._id)).length, 0, "except itself");
  assert.equal(await b.remove(inA._id, inA), false);
  assert.equal((await BookingModelDef.listAll()).length, 1, "the timers read every hall");
  await b.create(booking({ requestId: "r-1", bookingNumber: 222222 }));
  await assert.rejects(a.create(booking({ requestId: "r-1", bookingNumber: 333333 })), (e) => e.code === 11000, "a request id once per hall");
  await assert.rejects(b.create(booking({ requestId: "r-9", bookingNumber: 111111 })), (e) => e.code === 11000, "a booking number once in the system");
  assert.throws(() => BookingModelDef.forHall("x"), /hall/);
});

test("replace and remove only on the version read; restore puts it back under its id", async (t) => {
  if (!db.available(t)) return;
  await db.clear();
  const a = BookingModelDef.forHall(A);
  const made = await a.create(booking());
  const later = new Date(made.updatedAt.getTime() + 5);
  const saved = await a.replace(made._id, made, { ...made, status: "cancelled", cancellation: { retainedAmount: 50 }, cancelReason: "x", cancelledAt: later, updatedAt: later, lastPaymentNumber: 2 });
  assert.equal(saved.status, "cancelled");
  assert.equal(saved.cancellation.retainedAmount, 50);
  assert.equal(saved.lastPaymentNumber, 2);
  assert.equal(saved.hallId, A);
  assert.equal(await a.replace(made._id, made, { status: "draft" }), null, "the old version no longer matches");
  const all = await BookingModelDef.replace(made._id, saved, { status: "completed", completedAt: later, updatedAt: new Date(later.getTime() + 1) });
  assert.equal(all.status, "completed", "the completion job writes through the model of every hall");
  assert.equal(await a.remove(made._id, saved), false);
  assert.equal(await a.remove(made._id, all), true);
  await a.restore(all);
  assert.equal((await a.findById(made._id)).status, "completed");
});

test("payments: per hall, by booking; update and remove", async (t) => {
  if (!db.available(t)) return;
  const a = PaymentModelDef.forHall(A), b = PaymentModelDef.forHall(B);
  const p = await a.create({ bookingId: "x", paymentNumber: 1, paymentDate: "2027-01-01", dueDate: null, amount: 500, method: "cash", type: "deposit", reference: "", notes: "", createdBy: "u1", createdAt: new Date(), updatedAt: new Date(), junk: 1 });
  assert.equal(p.hallId, A);
  assert.equal("junk" in p, false);
  assert.equal((await b.listFor("x")).length, 0);
  assert.equal((await a.listFor("x")).length, 1);
  assert.equal((await a.listActive()).length, 1);
  assert.equal((await a.update(p._id, { amount: 600, updatedBy: "u2" })).amount, 600);
  assert.equal(await b.update(p._id, { amount: 1 }), null);
  await assert.rejects(a.create({ bookingId: "x", paymentNumber: 1, amount: 1, type: "deposit" }), (e) => e.code === 11000);
  await assert.rejects(a.create({ bookingId: "x", paymentNumber: 2, amount: 1, type: "gift" }), /type/);
  assert.equal(await b.remove(p._id), false);
  assert.equal(await a.remove(p._id), true);
  await a.create({ ...p, _id: p._id });
  assert.equal((await a.findById(p._id)).amount, 500, "a removed payment put back as it was (undo)");
});
