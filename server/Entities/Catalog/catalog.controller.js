// The catalogs' business logic (the food menu and the table types), for one
// hall's model: list, get, create, update, remove (into the recycle bin), and
// the recycle bin's restore and purge for this kind.
const { checkVersion, staleAnswer, nextStamp, editorStamp, lockedAnswer } = require("../../middleware/lockGuard");
const { logWithSource } = require("../../middleware/logger");

// ---- input -----------------------------------------------------------------
// A description and a unit price only. The description is stored as typed (no
// HTML escaping): whoever shows it escapes. The quantity belongs to the booking.
const MAX_DESCRIPTION = 200;
const MAX_PRICE = 100000000; // ₪1,000,000 in agorot
const collapse = (text) => String(text).replace(/\s+/g, " ").trim();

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

// ---- the controller --------------------------------------------------------
const SERVER_ERROR = { ok: false, code: "SERVER_ERROR", message: "אירעה שגיאה בלתי צפויה. נסו שוב" };
const NOT_FOUND = { ok: false, code: "NOT_FOUND", message: "הפריט לא נמצא" };
const DUPLICATE = { ok: false, code: "DUPLICATE", field: "description", message: "כבר קיים פריט בשם הזה" };
const isDuplicate = (err) => err?.code === 11000 || /E11000/.test(String(err?.message));

const toClient = (doc) => (doc ? {
  id: String(doc._id),
  description: doc.description,
  unitPrice: doc.unitPrice,
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
} : null);

const byDescription = new Intl.Collator("he", { sensitivity: "base", numeric: true });

function createCatalogController({ kind, model, notify = () => {}, bin, holderOf, now = () => new Date() }) {
  const tell = (id) => { try { notify(kind, String(id)); } catch { /* live updates are best effort */ } };
  const guard = (name, fn) => async (req, res) => {
    try { return await fn(req, res); } catch (err) {
      logWithSource(`Catalog.${kind}.${name}`, err);
      return res.status(500).json(SERVER_ERROR);
    }
  };
  // 423 when another tab holds the item's lock.
  const lockedBy = async (req, id) => holderOf(`${kind}:${id}`, req.get("X-Client-Id") || null);

  return {
    list: guard("list", async (req, res) => {
      const items = (await model.list()).map(toClient).sort((a, b) => byDescription.compare(a.description, b.description));
      return res.status(200).json({ ok: true, items });
    }),

    get: guard("get", async (req, res) => {
      const doc = await model.findById(req.params.id);
      if (!doc) return res.status(404).json(NOT_FOUND);
      return res.status(200).json({ ok: true, item: toClient(doc) });
    }),

    create: guard("create", async (req, res) => {
      const input = normalizeCatalogItem(req.body);
      if (!input.ok) return res.status(400).json({ ok: false, code: "INVALID", field: input.field, message: input.message });
      try {
        const doc = await model.create({ ...input.value, ...editorStamp(req) }, now());
        tell(doc._id);
        return res.status(201).json({ ok: true, item: toClient(doc) });
      } catch (err) {
        if (isDuplicate(err)) return res.status(409).json(DUPLICATE);
        throw err;
      }
    }),

    update: guard("update", async (req, res) => {
      const current = await model.findById(req.params.id);
      if (!current) return res.status(404).json(NOT_FOUND);
      const holder = await lockedBy(req, current._id);
      if (holder) return res.status(423).json(lockedAnswer(holder));
      const stale = checkVersion(current, req, toClient);
      if (stale) return res.status(409).json(stale);
      const input = normalizeCatalogItem(req.body);
      if (!input.ok) return res.status(400).json({ ok: false, code: "INVALID", field: input.field, message: input.message });
      try {
        const saved = await model.replace(current._id, current, { ...input.value, ...editorStamp(req), updatedAt: nextStamp(current, now().getTime()) });
        if (!saved) return res.status(409).json(staleAnswer(toClient(await model.findById(current._id))));
        tell(saved._id);
        return res.status(200).json({ ok: true, item: toClient(saved) });
      } catch (err) {
        if (isDuplicate(err)) return res.status(409).json(DUPLICATE);
        throw err;
      }
    }),

    remove: guard("delete", async (req, res) => {
      const current = await model.findById(req.params.id);
      if (!current) return res.status(404).json(NOT_FOUND);
      const holder = await lockedBy(req, current._id);
      if (holder) return res.status(423).json(lockedAnswer(holder));
      const { descriptionKey, ...data } = current; // eslint-disable-line no-unused-vars
      const binId = await bin.put(kind, { refId: current._id, label: current.description, data: { ...data, _id: String(current._id) }, actor: req.actor });
      let removed = false;
      try { removed = await model.remove(current._id); } finally { if (!removed) await bin.drop(binId); }
      if (!removed) return res.status(404).json(NOT_FOUND);
      tell(current._id);
      return res.status(200).json({ ok: true });
    }),

    // The recycle bin's two steps for this kind.
    trashHooks: {
      async restore(entry) {
        try {
          await model.restore(entry.data);
        } catch (err) {
          if (isDuplicate(err)) return { ok: false, status: 409, code: "DUPLICATE", message: `${DUPLICATE.message}. שנו את שם הפריט הקיים ונסו שוב` };
          throw err;
        }
        tell(entry.refId);
        return { ok: true };
      },
      async purge() { return { failed: 0 }; },
    },
  };
}

module.exports = { createCatalogController, normalizeCatalogItem, toClient, MAX_DESCRIPTION, MAX_PRICE };
