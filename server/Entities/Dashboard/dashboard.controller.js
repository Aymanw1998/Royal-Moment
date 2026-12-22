// The home page of the hall in effect: its numbers, its calendar month and
// the next events, in one object, from the bookings and payments documents.
// buildDashboard is pure: the handler reads the documents and the time.
const { logWithSource } = require("../../middleware/logger");
const clock = require("../../utils/clock");
const { israelNow, eventStart, eventEnd, stamp } = require("../../utils/israelTime");

const TAKES_TIME = new Set(["draft", "pending", "approved"]);
const PAYMENT_SIGN = { deposit: 1, partial: 1, final: 1, refund: -1 };
const UPCOMING_LIMIT = 6;

const isMonth = (value) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value));
const money = (value) => (Number.isFinite(Number(value)) ? Math.round(Number(value)) : 0);
const inMonth = (date, month) => String(date || "").slice(0, 7) === month;
// A payment date is "YYYY-MM-DD" (Israel); a Date or an ISO time is read as its Israel day.
const dayOf = (value) => {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = value instanceof Date ? value : new Date(String(value || ""));
  return Number.isNaN(date.getTime()) ? "" : israelNow(date).date;
};
const byStart = (a, b) => stamp(eventStart(a.event)).localeCompare(stamp(eventStart(b.event)));

// What the calendar and the lists show of a booking.
const item = (b) => ({
  id: String(b._id),
  bookingNumber: b.bookingNumber ?? null,
  customerName: b.customer?.fullName || "",
  eventType: b.event?.typeName || "",
  date: b.event.date,
  startTime: b.event.startTime || "",
  endTime: b.event.endTime || "",
  status: b.status,
});

function buildDashboard({ bookings = [], payments = [], month, now = new Date() }) {
  const here = israelNow(now);
  const nowStamp = `${here.date} ${here.time}`;
  const shownMonth = isMonth(month) ? month : here.month;
  const live = bookings.filter((b) => !b.deletedAt && b.event?.date);
  const liveIds = new Set(live.map((b) => String(b._id)));

  const upcoming = live
    .filter((b) => TAKES_TIME.has(b.status) && stamp(eventEnd(b.event)) > nowStamp)
    .sort(byStart);

  const incomeThisMonth = payments
    .filter((p) => !p.deletedAt && liveIds.has(String(p.bookingId)) && inMonth(dayOf(p.paymentDate), here.month))
    .reduce((sum, p) => sum + (PAYMENT_SIGN[p.type] || 0) * money(p.amount), 0);

  const openBalances = live.reduce((sum, b) => sum + Math.max(0, money(b.summary?.balance)), 0);

  return {
    month: shownMonth,
    today: here.date,
    cards: {
      eventsThisMonth: live.filter((b) => b.status !== "cancelled" && inMonth(b.event.date, here.month)).length,
      upcomingEvents: upcoming.length,
      incomeThisMonth,
      openBalances,
    },
    calendar: live.filter((b) => b.status !== "cancelled" && inMonth(b.event.date, shownMonth)).sort(byStart).map(item),
    upcoming: upcoming.slice(0, UPCOMING_LIMIT).map(item),
  };
}

const SERVER_ERROR = { ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };
const INVALID_MONTH = { ok: false, code: "INVALID_MONTH", message: "חודש לא תקין" };

// The hall in effect's own figures.
async function get(req, res) {
  const { month } = req.query;
  if (month !== undefined && !isMonth(month)) return res.status(400).json(INVALID_MONTH);
  try {
    const { BookingModelDef } = require("../Bookings/booking.model");
    const { PaymentModelDef } = require("../Payments/payment.model");
    const [b, p] = await Promise.all([BookingModelDef.forHall(req.hallId).listActive(), PaymentModelDef.forHall(req.hallId).listActive()]);
    return res.status(200).json({ ok: true, dashboard: buildDashboard({ bookings: b, payments: p, month, now: clock.now() }) });
  } catch (err) {
    logWithSource("Dashboard.get", err);
    return res.status(500).json(SERVER_ERROR);
  }
}

module.exports = { get, buildDashboard, isMonth, TAKES_TIME };
