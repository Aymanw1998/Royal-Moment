// Money is kept in agorot (whole numbers); shown in shekels, Hebrew style.
const WHOLE = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
const WITH_AGOROT = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatMoney(agorot) {
  const value = Number.isFinite(Number(agorot)) ? Math.round(Number(agorot)) : 0;
  return (value % 100 === 0 ? WHOLE : WITH_AGOROT).format(value / 100);
}
