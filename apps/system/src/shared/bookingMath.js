// GENERATED from shared/bookingMath.js by tools/sync-shared.js. Do not edit here.
// The booking money formula (spec §7 stage 4): the one copy both the server
// and the screens use (the screens get a generated copy: node tools/sync-shared.js).
// Everything is in whole agorot; rounding is half-up. No imports.
var PAYMENT_STATUSES = ["unpaid", "partial", "paid", "refund_due"];
var DISCOUNT_TYPES = ["none", "amount", "percent", "agreed"];

function roundHalfUp(x) {
  return x < 0 ? -Math.floor(-x + 0.5) : Math.floor(x + 0.5);
}

function refuse(message) {
  var error = new Error(message);
  error.field = "pricing.discountValue";
  throw error;
}

function lineTotals(lines) {
  return (lines || []).map(function (l) {
    var copy = Object.assign({}, l);
    copy.lineTotal = Number(l.quantity || 0) * Number(l.unitPrice || 0);
    return copy;
  });
}

function sum(list, pick) {
  return list.reduce(function (total, item) { return total + pick(item); }, 0);
}

function discountOf(subtotal, pricing) {
  var type = pricing && DISCOUNT_TYPES.indexOf(pricing.discountType) >= 0 ? pricing.discountType : "none";
  var value = Number(pricing && pricing.discountValue) || 0;
  if (type === "none") return 0;
  if (value < 0) refuse("ההנחה לא יכולה להיות שלילית");
  if (type === "amount") return Math.min(roundHalfUp(value), subtotal);
  if (type === "percent") {
    if (value > 100) refuse("אחוז ההנחה צריך להיות בין 0 ל-100");
    return roundHalfUp(subtotal * value / 100);
  }
  if (roundHalfUp(value) > subtotal) refuse("המחיר המוסכם לא יכול להיות גבוה מהסכום לפני ההנחה");
  return subtotal - roundHalfUp(value);
}

// input: { foodItems, tables, extras, pricing: { discountType, discountValue,
// vatIncluded, vatRate }, payments: [{ type, amount }], status, cancellation }
// What the payments mean against the deal's total.
function paymentStatusOf(paidNet, total) {
  return paidNet <= 0 ? "unpaid" : paidNet < total ? "partial" : paidNet === total ? "paid" : "refund_due";
}

// The paid amounts from the recorded payments: deposits, other payments, refunds, net.
function paidOf(payments) {
  var amountOf = function (types) {
    return sum((payments || []).filter(function (p) { return types.indexOf(p.type) >= 0; }), function (p) { return Number(p.amount) || 0; });
  };
  var deposits = amountOf(["deposit"]);
  var otherPayments = amountOf(["partial", "final"]);
  var refunds = amountOf(["refund"]);
  return { deposits: deposits, otherPayments: otherPayments, refunds: refunds, paidNet: deposits + otherPayments - refunds };
}

function computeBooking(input) {
  var food = lineTotals(input.foodItems);
  var tables = lineTotals(input.tables);
  var extras = lineTotals(input.extras);
  var pricing = input.pricing || {};
  var lineSum = function (l) { return l.lineTotal; };
  var foodTotal = sum(food, lineSum);
  var tablesTotal = sum(tables, lineSum);
  var extrasTotal = sum(extras, lineSum);
  var hallTotal = Math.max(0, Math.round(Number(pricing.hallPrice) || 0)); // the hall's base price
  var subtotal = hallTotal + foodTotal + tablesTotal + extrasTotal;
  var discount = discountOf(subtotal, pricing);
  var afterDiscount = subtotal - discount;
  var rate = Number(pricing.vatRate) || 0;
  var included = pricing.vatIncluded !== false;
  var total, vat, beforeVat;
  if (included) {
    total = afterDiscount;
    vat = roundHalfUp(total * rate / (100 + rate));
    beforeVat = total - vat;
  } else {
    beforeVat = afterDiscount;
    vat = roundHalfUp(beforeVat * rate / 100);
    total = beforeVat + vat;
  }
  if (input.status === "cancelled" && input.cancellation) total = roundHalfUp(Number(input.cancellation.retainedAmount) || 0);

  var paid = paidOf(input.payments);
  var deposits = paid.deposits;
  var otherPayments = paid.otherPayments;
  var refunds = paid.refunds;
  var paidNet = paid.paidNet;
  var balance = total - paidNet;
  var paymentStatus = paymentStatusOf(paidNet, total);

  return {
    lines: { foodItems: food, tables: tables, extras: extras },
    summary: {
      hallTotal: hallTotal, foodTotal: foodTotal, tablesTotal: tablesTotal, extrasTotal: extrasTotal, subtotal: subtotal,
      discount: discount, afterDiscount: afterDiscount, beforeVat: beforeVat, vat: vat, total: total,
      deposits: deposits, otherPayments: otherPayments, refunds: refunds, paidNet: paidNet, balance: balance,
    },
    paymentStatus: paymentStatus,
  };
}

module.exports = { computeBooking: computeBooking, paidOf: paidOf, paymentStatusOf: paymentStatusOf, roundHalfUp: roundHalfUp, PAYMENT_STATUSES: PAYMENT_STATUSES, DISCOUNT_TYPES: DISCOUNT_TYPES };
