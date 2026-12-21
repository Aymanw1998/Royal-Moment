// Money is kept in agorot (whole numbers); shown in shekels, Hebrew style.
const WHOLE = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
const WITH_AGOROT = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatMoney(agorot) {
  const value = Number.isFinite(Number(agorot)) ? Math.round(Number(agorot)) : 0;
  return (value % 100 === 0 ? WHOLE : WITH_AGOROT).format(value / 100);
}

// A price the user typed, in shekels ("12.5", "12,50", "₪ 1,200", "1,200.75"),
// as agorot; null when it is not a price (empty, negative, over ₪1,000,000,
// more than two digits after the point).
const MAX_AGOROT = 100000000;
export function parseMoney(text) {
  let s = String(text ?? "").replace(/[₪\s\u200e\u200f]/g, "");
  if (!s) return null;
  // A comma followed by exactly 1–2 digits at the end, with no point, is a decimal comma.
  if (!s.includes(".") && /,\d{1,2}$/.test(s)) s = s.replace(/,(\d{1,2})$/, ".$1");
  s = s.replace(/,(?=\d{3}(\D|$))/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  const agorot = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(agorot) && agorot <= MAX_AGOROT ? agorot : null;
}

// Agorot as the text a price field starts with: "12.50", "1200", "0".
export const moneyInput = (agorot) => {
  const value = Math.round(Number(agorot) || 0);
  return value % 100 === 0 ? String(value / 100) : (value / 100).toFixed(2);
};
