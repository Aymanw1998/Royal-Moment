import { monthGrid, shiftMonth, todayIL, formatDateHe, monthTitle, isMonth } from "./dates";

test("monthGrid: whole weeks, Sunday to Saturday", () => {
  const grid = monthGrid("2026-12");
  expect(grid).toHaveLength(35);
  expect(grid[0]).toEqual({ date: "2026-11-29", inMonth: false });
  expect(grid[2]).toEqual({ date: "2026-12-01", inMonth: true });
  expect(grid[34]).toEqual({ date: "2027-01-02", inMonth: false });
  const feb = monthGrid("2026-02"); // starts on a Sunday, 28 days
  expect(feb[0].date).toBe("2026-02-01");
  expect(feb).toHaveLength(28);
  expect(monthGrid("2026-08")).toHaveLength(42);
});

test("shiftMonth across years; isMonth", () => {
  expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  expect(shiftMonth("2026-05", 12)).toBe("2027-05");
  expect(isMonth("2026-12")).toBe(true);
  expect(isMonth("2026-13")).toBe(false);
});

test("today in Israel; Hebrew date and month titles", () => {
  expect(todayIL(new Date("2026-12-31T22:30:00Z"))).toBe("2027-01-01");
  expect(formatDateHe("2026-12-21")).toBe("יום שני, 21 בדצמבר 2026");
  expect(monthTitle("2026-12")).toBe("דצמבר 2026");
});
