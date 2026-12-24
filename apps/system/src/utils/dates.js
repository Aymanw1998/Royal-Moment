// Calendar dates as "YYYY-MM-DD" and months as "YYYY-MM", Gregorian, in Israel.
import app from "../i18n/strings/app.he";
import home from "../i18n/strings/home.he";

const DAY_MS = 86400000;
const toDate = (day) => new Date(`${day}T00:00:00Z`);
const toDay = (date) => date.toISOString().slice(0, 10);

export const isMonth = (value) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value));

export const addDays = (day, days) => toDay(new Date(toDate(day).getTime() + days * DAY_MS));

export function shiftMonth(month, delta) {
  const [y, m] = month.split("-").map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

// The days of the month's calendar: whole weeks from Sunday to Saturday.
export function monthGrid(month) {
  const first = `${month}-01`;
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const start = addDays(first, -toDate(first).getUTCDay());
  const end = addDays(last, 6 - toDate(last).getUTCDay());
  const days = [];
  for (let day = start; day <= end; day = addDays(day, 1)) days.push({ date: day, inMonth: day.slice(0, 7) === month });
  return days;
}

const IL_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" });
export const todayIL = (now = new Date()) => IL_DATE.format(now);

// "יום שני, 21 בדצמבר 2026"
export function formatDateHe(day) {
  const d = toDate(day);
  return `יום ${app.weekdays[d.getUTCDay()]}, ${d.getUTCDate()} ${app.months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

const IL_TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
// A moment (ISO) in Israel: "21.12.2026 19:05"
export function formatDateTime(value) {
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? "" : `${formatShortDate(todayIL(at))} ${IL_TIME.format(at)}`;
}

// "21.12.2026"
export const formatShortDate = (day) => day.split("-").reverse().join(".");

// "דצמבר 2026"
export function monthTitle(month) {
  const [y, m] = month.split("-").map(Number);
  return `${home.calendar.months[m - 1]} ${y}`;
}
