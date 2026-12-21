// The catalogs (food menu, table types): a description and a unit price only.
// The description is stored as typed (no HTML escaping): whoever shows it escapes.
// The quantity belongs to the booking (spec §5, §6).
const MAX_DESCRIPTION = 200;
const MAX_PRICE = 100000000; // ₪1,000,000 in agorot

const collapse = (text) => String(text).replace(/\s+/g, " ").trim();

// Two descriptions are the same item when they differ only in case or spaces.
const descriptionKey = (text) => collapse(text).toLocaleLowerCase("he");

function normalizeCatalogItem(body = {}) {
  const description = typeof body.description === "string" ? collapse(body.description) : "";
  if (!description) return { ok: false, field: "description", message: "יש להזין תיאור" };
  if (description.length > MAX_DESCRIPTION) return { ok: false, field: "description", message: `התיאור ארוך מדי (עד ${MAX_DESCRIPTION} תווים)` };
  const { unitPrice } = body;
  if (typeof unitPrice !== "number" || !Number.isInteger(unitPrice) || unitPrice < 0 || unitPrice > MAX_PRICE) {
    return { ok: false, field: "unitPrice", message: "יש להזין מחיר תקין (0 ומעלה, עד ₪1,000,000)" };
  }
  return { ok: true, value: { description, unitPrice } };
}

module.exports = { descriptionKey, normalizeCatalogItem, MAX_DESCRIPTION, MAX_PRICE };
