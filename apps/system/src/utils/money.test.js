import { formatMoney } from "./money";

test("agorot as shekels: ₪, thousands separator, agorot only when there are some", () => {
  expect(formatMoney(1250000)).toContain("12,500");
  expect(formatMoney(1250000)).toContain("₪");
  expect(formatMoney(1250000)).not.toContain(".");
  expect(formatMoney(1250050)).toContain("12,500.50");
  expect(formatMoney(0)).toContain("0");
  expect(formatMoney(-50000)).toContain("500");
  expect(formatMoney(undefined)).toContain("0");
});

test("parseMoney: typed shekels as agorot; anything else is null", () => {
  const { parseMoney } = require("./money");
  expect(parseMoney("12.5")).toBe(1250);
  expect(parseMoney("12,50")).toBe(1250);
  expect(parseMoney("₪ 1,200")).toBe(120000);
  expect(parseMoney("1,200.75")).toBe(120075);
  expect(parseMoney(" 80 ")).toBe(8000);
  expect(parseMoney("0")).toBe(0);
  expect(parseMoney("12.345")).toBeNull();
  expect(parseMoney("")).toBeNull();
  expect(parseMoney("-3")).toBeNull();
  expect(parseMoney("abc")).toBeNull();
  expect(parseMoney("1.2.3")).toBeNull();
  expect(parseMoney("20000000")).toBeNull();
});

test("moneyInput: agorot as the text a price field starts with", () => {
  const { moneyInput } = require("./money");
  expect(moneyInput(1250)).toBe("12.50");
  expect(moneyInput(120000)).toBe("1200");
  expect(moneyInput(0)).toBe("0");
});
