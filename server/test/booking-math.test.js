// The one booking formula (spec §7 stage 4), shared by the server and the screens.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { computeBooking, roundHalfUp, PAYMENT_STATUSES } = require("../../shared/bookingMath");

const line = (quantity, unitPrice, description = "x") => ({ description, quantity, unitPrice });
const pay = (type, amount) => ({ type, amount });
const base = {
  foodItems: [line(5, 8000, "מגש סלטים"), line(100, 6500, "מנת עוף עם אורז"), line(4, 12000, "מגש קינוחים")],
  tables: [line(10, 15000), line(5, 20000), line(1, 50000)],
  extras: [],
  pricing: { discountType: "none", discountValue: 0, vatIncluded: true, vatRate: 18 },
  payments: [],
};

test("line totals and section totals: the source spec's examples", () => {
  const r = computeBooking(base);
  assert.deepEqual(r.lines.foodItems.map((l) => l.lineTotal), [40000, 650000, 48000]);
  assert.equal(r.summary.foodTotal, 738000);
  assert.equal(r.summary.tablesTotal, 300000);
  assert.equal(r.summary.extrasTotal, 0);
  assert.equal(r.summary.subtotal, 1038000);
});

test("VAT included: the total is the price, the VAT is inside it", () => {
  const r = computeBooking({ ...base, foodItems: [line(1, 118000)], tables: [] });
  assert.equal(r.summary.total, 118000);
  assert.equal(r.summary.vat, 18000);
  assert.equal(r.summary.beforeVat, 100000);
});

test("VAT not included: added on top", () => {
  const r = computeBooking({ ...base, foodItems: [line(1, 100000)], tables: [], pricing: { ...base.pricing, vatIncluded: false } });
  assert.equal(r.summary.beforeVat, 100000);
  assert.equal(r.summary.vat, 18000);
  assert.equal(r.summary.total, 118000);
});

test("discounts: amount (capped), percent (half-up), agreed price (not above the subtotal)", () => {
  const one = (pricing, price = 100000) => computeBooking({ ...base, foodItems: [line(1, price)], tables: [], pricing: { ...base.pricing, ...pricing } }).summary;
  assert.equal(one({ discountType: "amount", discountValue: 5000 }).discount, 5000);
  assert.equal(one({ discountType: "amount", discountValue: 500000 }).discount, 100000);
  assert.equal(one({ discountType: "percent", discountValue: 10 }).afterDiscount, 90000);
  assert.equal(one({ discountType: "percent", discountValue: 33.33 }, 1001).discount, 334); // 333.633 → 334
  assert.equal(one({ discountType: "percent", discountValue: 50 }, 1).discount, 1); // 0.5 → 1
  assert.equal(one({ discountType: "agreed", discountValue: 85000 }).total, 85000);
  assert.equal(one({ discountType: "agreed", discountValue: 85000 }).discount, 15000);
  assert.throws(() => one({ discountType: "agreed", discountValue: 100001 }), (e) => e.field === "pricing.discountValue" && /המחיר המוסכם/.test(e.message));
  assert.throws(() => one({ discountType: "percent", discountValue: 101 }), (e) => e.field === "pricing.discountValue");
  assert.throws(() => one({ discountType: "amount", discountValue: -1 }), (e) => e.field === "pricing.discountValue");
});

test("rounding half-up on VAT; whole agorot everywhere", () => {
  assert.equal(roundHalfUp(0.5), 1);
  assert.equal(roundHalfUp(2.4999), 2);
  const r = computeBooking({ ...base, foodItems: [line(1, 1003)], tables: [], pricing: { ...base.pricing, vatIncluded: false, vatRate: 17 } });
  assert.equal(r.summary.vat, 171); // 170.51
  for (const v of Object.values(r.summary)) assert.ok(Number.isInteger(v));
});

test("payments: deposits, other payments, refunds, balance and payment status", () => {
  const priced = { ...base, foodItems: [line(1, 100000)], tables: [] };
  const status = (payments) => computeBooking({ ...priced, payments });
  assert.deepEqual(PAYMENT_STATUSES, ["unpaid", "partial", "paid", "refund_due"]);
  assert.equal(status([]).paymentStatus, "unpaid");
  const partial = status([pay("deposit", 20000), pay("partial", 30000)]);
  assert.equal(partial.summary.deposits, 20000);
  assert.equal(partial.summary.otherPayments, 30000);
  assert.equal(partial.summary.paidNet, 50000);
  assert.equal(partial.summary.balance, 50000);
  assert.equal(partial.paymentStatus, "partial");
  assert.equal(status([pay("deposit", 20000), pay("final", 80000)]).paymentStatus, "paid");
  const over = status([pay("final", 120000)]);
  assert.equal(over.paymentStatus, "refund_due");
  assert.equal(over.summary.balance, -20000);
  const refunded = status([pay("final", 120000), pay("refund", 20000)]);
  assert.equal(refunded.summary.refunds, 20000);
  assert.equal(refunded.paymentStatus, "paid");
  assert.equal(status([pay("deposit", 1000), pay("refund", 1000)]).paymentStatus, "unpaid");
});

test("a cancelled booking's total is the amount the business keeps", () => {
  const r = computeBooking({ ...base, status: "cancelled", cancellation: { retainedAmount: 30000 }, payments: [pay("deposit", 50000)] });
  assert.equal(r.summary.total, 30000);
  assert.equal(r.summary.balance, -20000);
  assert.equal(r.paymentStatus, "refund_due");
  assert.equal(r.summary.subtotal, 1038000, "the items stay as they were");
});

test("the screens use the very same file", () => {
  const server = fs.readFileSync(path.join(__dirname, "../../shared/bookingMath.js"), "utf8");
  const client = fs.readFileSync(path.join(__dirname, "../../apps/system/src/shared/bookingMath.js"), "utf8");
  assert.equal(client.replace(/^\/\/ GENERATED.*\r?\n/, ""), server, "run: node tools/sync-shared.js");
});

test("the hall's base price is part of the deal: before the discount and the VAT", () => {
  const hall = { ...base, foodItems: [line(1, 100000)], tables: [], pricing: { ...base.pricing, hallPrice: 500000, discountType: "percent", discountValue: 10 } };
  const r = computeBooking(hall);
  assert.equal(r.summary.hallTotal, 500000);
  assert.equal(r.summary.subtotal, 600000);
  assert.equal(r.summary.discount, 60000);
  assert.equal(r.summary.total, 540000);
  assert.equal(computeBooking({ ...base, pricing: { ...base.pricing } }).summary.hallTotal, 0);
});
