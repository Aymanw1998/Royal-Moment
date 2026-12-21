// Dates and times as the hall lives them: in Israel (Asia/Jerusalem), with
// dates as "YYYY-MM-DD" and times as "HH:mm".
const FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

// The date, time and month in Israel at `date`.
function israelNow(date = new Date()) {
  const parts = Object.fromEntries(FORMAT.formatToParts(date).map((p) => [p.type, p.value]));
  const day = `${parts.year}-${parts.month}-${parts.day}`;
  return { date: day, time: `${parts.hour}:${parts.minute}`, month: day.slice(0, 7) };
}

// "YYYY-MM-DD" plus `days`.
function addDays(day, days) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const eventStart = (event) => ({ date: event.date, time: event.startTime });

// An event that ends at or before its start time (18:00–02:00) ends the next day.
function eventEnd(event) {
  const nextDay = String(event.endTime) <= String(event.startTime);
  return { date: nextDay ? addDays(event.date, 1) : event.date, time: event.endTime };
}

// "YYYY-MM-DD HH:mm" sorts and compares like the moment it names.
const stamp = ({ date, time }) => `${date} ${time}`;

module.exports = { israelNow, addDays, eventStart, eventEnd, stamp };
