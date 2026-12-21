// The home page in one object, from the bookings and payments documents (the
// shapes of spec §7 stage 4). Pure: the route reads the documents and the time.
const { israelNow, eventStart, eventEnd, stamp } = require("../utils/israelTime");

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
  guests: b.event?.guests ?? null,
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

module.exports = { buildDashboard, isMonth, TAKES_TIME };
