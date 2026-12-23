// The system has two addresses: the one that starts with "me." shows
// everything; any other one (royal.<domain>) is the same system and the same
// actions, without money. The computer itself (localhost) shows everything,
// for development.
//   checkSite     every request: reads the Host and sets req.hideMoney
//   withoutMoney  /api: takes the money out of every JSON answer, and out of
//                 what is sent (the controllers keep the stored prices)
//   refuseMoney   routes that are money themselves (payments, the document)
// The address hides money from the screen; it is not a permission: the same
// user sees everything on the "me." address.
const MONEY_KEY = /price|pricing|amount|balance|payment|paid|income|discount|lineTotal|^summary$|^vat$|^cancellation$/i;

const WITH_MONEY = /^(me\..+|localhost(:\d+)?|127\.0\.0\.1(:\d+)?|\[::1\](:\d+)?)$/i;
function checkSite(req, res, next) {
  // The Host as received (never X-Forwarded-Host, which a caller could set).
  req.hideMoney = !WITH_MONEY.test(String(req.headers.host || "").trim());
  next();
}

function strip(value) {
  if (Array.isArray(value)) return value.map(strip);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !MONEY_KEY.test(key)).map(([key, v]) => [key, strip(v)]));
}

function withoutMoney(req, res, next) {
  // The app hides its money fields by this word (apps/system utils/moneyShown).
  res.set("X-Money", req.hideMoney ? "hidden" : "shown");
  if (!req.hideMoney) return next();
  if (req.body && typeof req.body === "object") req.body = strip(req.body);
  for (const key of Object.keys(req.query)) if (MONEY_KEY.test(key)) delete req.query[key];
  const json = res.json.bind(res);
  // Through JSON first, so dates and database documents become plain values.
  res.json = (body) => json(body === undefined ? body : strip(JSON.parse(JSON.stringify(body))));
  return next();
}

const refuseMoney = (req, res, next) => (req.hideMoney
  ? res.status(403).json({ ok: false, code: "NO_MONEY_HERE", message: "תשלומים ומסמכים עם סכומים אינם זמינים בכתובת הזו" })
  : next());

// Lines sent without prices (a booking saved there) get them back: from the
// stored lines (the same name, then the same catalog item), else from the
// catalog, else (a corrected name) from the same place in a list of the same
// length; an item found nowhere costs 0. Each stored line is used once.
function pricedLines(sent, stored = [], catalog = []) {
  if (!Array.isArray(sent)) return sent;
  const free = new Set(stored);
  const out = sent.map((line) => ({ ...(line && typeof line === "object" ? line : {}) }));
  const left = new Set(out);
  const match = (same) => {
    for (const line of [...left]) {
      const hit = [...free].find((old) => same(line, old));
      if (!hit) continue;
      line.unitPrice = hit.unitPrice;
      free.delete(hit); left.delete(line);
    }
  };
  const sameName = (a, b) => String(a.description || "").trim() === String(b.description || "").trim();
  const sameItem = (a, b) => Boolean(a.catalogId) && a.catalogId === b.catalogId;
  match((a, b) => sameName(a, b) && a.quantity === b.quantity);
  match(sameName);
  match(sameItem);
  for (const line of [...left]) {
    const item = catalog.find((c) => String(c._id) === String(line.catalogId)) || catalog.find((c) => sameName(line, c));
    if (item) { line.unitPrice = item.unitPrice; left.delete(line); }
  }
  if (out.length === stored.length) match((a, b) => out.indexOf(a) === stored.indexOf(b));
  for (const line of left) line.unitPrice = 0;
  return out;
}

module.exports = { checkSite, withoutMoney, refuseMoney, pricedLines };
