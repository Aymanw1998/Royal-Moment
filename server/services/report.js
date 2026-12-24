// The hall's report for a period. Two different things, each by its own date:
//   money received - the payments whose date is in the period (refunds taken off);
//   events         - the events held in the period, their price and what is owed.
// Drafts and cancelled events are only counted: they are in no price or balance.
const { withPayments } = require("./bookings");

const TYPES = { deposit: "מקדמה", partial: "חלקי", final: "סופי", refund: "החזר" };
const METHODS = { credit: "אשראי", cash: "מזומן", transfer: "העברה בנקאית", bit: "ביט", check: "המחאה", other: "אחר" };
const STATUS = { approved: "מאושרת", completed: "הושלמה" };
const signed = (p) => (p.type === "refund" ? -1 : 1) * (Number(p.amount) || 0);
const byDate = (key) => (a, b) => String(a[key]).localeCompare(String(b[key])) || (a.bookingNumber || 0) - (b.bookingNumber || 0);

function buildReport({ bookings = [], payments = [], from, to }) {
  const within = (date) => Boolean(date) && date >= from && date <= to;
  const byId = new Map(bookings.map((b) => [String(b._id), b]));
  const ofBooking = new Map();
  for (const p of payments) ofBooking.set(String(p.bookingId), [...(ofBooking.get(String(p.bookingId)) || []), p]);

  const received = payments.filter((p) => byId.has(String(p.bookingId)) && within(p.paymentDate)).map((p) => {
    const b = byId.get(String(p.bookingId));
    return { id: String(p._id), bookingNumber: b.bookingNumber, customerName: b.customer?.fullName || "", date: p.paymentDate, type: p.type, method: p.method, amount: signed(p), reference: p.reference || "" };
  }).sort(byDate("date"));

  const inPeriod = bookings.filter((b) => within(b.event?.date));
  const events = inPeriod.filter((b) => !["draft", "cancelled"].includes(b.status)).map((stored) => {
    const b = withPayments(stored, ofBooking.get(String(stored._id)) || []);
    return { id: String(b._id), bookingNumber: b.bookingNumber, customerName: b.customer?.fullName || "", typeName: b.event.typeName || "", date: b.event.date,
      status: b.status === "pending" ? "approved" : b.status, total: b.summary.total, vat: Number(b.summary.vat) || 0, paid: b.summary.paidNet, balance: b.summary.balance };
  }).sort(byDate("date"));

  const sum = (rows, key) => rows.reduce((n, r) => n + (Number(r[key]) || 0), 0);
  const group = (rows, keyOf, add) => {
    const out = new Map();
    for (const row of rows) out.set(keyOf(row), add(out.get(keyOf(row)), row));
    return [...out].map(([key, value]) => ({ key, ...value }));
  };
  const addAmount = (old, p) => ({ amount: (old?.amount || 0) + p.amount });
  return {
    from, to,
    income: {
      received: sum(received.filter((p) => p.amount > 0), "amount"),
      refunds: -sum(received.filter((p) => p.amount < 0), "amount"),
      net: sum(received, "amount"),
      byMethod: group(received, (p) => p.method, addAmount).sort((a, b) => b.amount - a.amount),
      byMonth: group(received, (p) => p.date.slice(0, 7), addAmount).sort((a, b) => a.key.localeCompare(b.key)),
    },
    totals: {
      events: events.length, total: sum(events, "total"), vat: sum(events, "vat"), paid: sum(events, "paid"),
      balance: events.reduce((n, e) => n + Math.max(0, e.balance), 0),
      drafts: inPeriod.filter((b) => b.status === "draft").length, cancelled: inPeriod.filter((b) => b.status === "cancelled").length,
    },
    byType: group(events, (e) => e.typeName, (old, e) => ({ count: (old?.count || 0) + 1, total: (old?.total || 0) + e.total })).sort((a, b) => b.total - a.total),
    events, payments: received,
  };
}

// The same report as the sheets of an Excel file.
function reportSheets(r) {
  const money = (title, width = 16) => ({ title, type: "money", width });
  const day = (d) => d.split("-").reverse().join(".");
  return [
    { name: "סיכום", columns: [{ title: `תקופה: ${day(r.from)} עד ${day(r.to)}`, width: 38 }, { title: "כמות", type: "number", width: 12 }, money("סכום", 18)], rows: [
      ["תשלומים שהתקבלו", null, r.income.received], ["החזרים", null, -r.income.refunds], ["הכנסות נטו", null, r.income.net], [],
      ["אירועים בתקופה", r.totals.events, r.totals.total], ["מתוכם מע״מ", null, r.totals.vat], ["שולם עבור האירועים", null, r.totals.paid], ["יתרות פתוחות", null, r.totals.balance],
      ["טיוטות (לא בסכומים)", r.totals.drafts], ["אירועים שבוטלו (לא בסכומים)", r.totals.cancelled], [],
      ...r.income.byMethod.map((m) => [`הכנסות: ${METHODS[m.key] || m.key}`, null, m.amount]), [],
      ...r.byType.map((t) => [`סוג אירוע: ${t.key || "ללא סוג"}`, t.count, t.total]),
    ] },
    { name: "אירועים", columns: [{ title: "מס׳ אירוע", type: "number", width: 12 }, { title: "תאריך", type: "date", width: 13 }, { title: "לקוח", width: 26 }, { title: "סוג אירוע", width: 16 }, { title: "סטטוס", width: 12 }, money("סכום"), money("מתוכו מע״מ"), money("שולם"), money("יתרה")],
      rows: r.events.map((e) => [e.bookingNumber, e.date, e.customerName, e.typeName, STATUS[e.status] || e.status, e.total, e.vat, e.paid, e.balance]) },
    { name: "תשלומים", columns: [{ title: "תאריך", type: "date", width: 13 }, { title: "מס׳ אירוע", type: "number", width: 12 }, { title: "לקוח", width: 26 }, { title: "סוג", width: 12 }, { title: "אמצעי", width: 16 }, money("סכום"), { title: "אסמכתא", width: 20 }],
      rows: r.payments.map((p) => [p.date, p.bookingNumber, p.customerName, TYPES[p.type] || p.type, METHODS[p.method] || p.method, p.amount, p.reference]) },
  ];
}

module.exports = { buildReport, reportSheets };
