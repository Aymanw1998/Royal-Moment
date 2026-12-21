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
