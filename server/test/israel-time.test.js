// utils/israelTime: "today" and "this month" are Israel's, and an event that
// ends earlier than it starts ends the next day.
const assert = require("node:assert/strict");
const test = require("node:test");
const { israelNow, eventEnd, eventStart } = require("../utils/israelTime");

test("israelNow: Israel's date, time and month (winter UTC+2, summer UTC+3)", () => {
  assert.deepEqual(israelNow(new Date("2026-12-31T22:30:00Z")), { date: "2027-01-01", time: "00:30", month: "2027-01" });
  assert.deepEqual(israelNow(new Date("2026-07-15T21:30:00Z")), { date: "2026-07-16", time: "00:30", month: "2026-07" });
  assert.deepEqual(israelNow(new Date("2026-12-21T10:05:00Z")), { date: "2026-12-21", time: "12:05", month: "2026-12" });
});

test("eventEnd: the same day, or the next day when it ends earlier than it starts", () => {
  assert.deepEqual(eventEnd({ date: "2026-12-21", startTime: "18:00", endTime: "23:30" }), { date: "2026-12-21", time: "23:30" });
  assert.deepEqual(eventEnd({ date: "2026-12-31", startTime: "20:00", endTime: "02:00" }), { date: "2027-01-01", time: "02:00" });
  assert.deepEqual(eventEnd({ date: "2028-02-28", startTime: "20:00", endTime: "20:00" }), { date: "2028-02-29", time: "20:00" });
  assert.deepEqual(eventStart({ date: "2026-12-21", startTime: "18:00" }), { date: "2026-12-21", time: "18:00" });
});
