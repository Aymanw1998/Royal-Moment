// The catalogs' business logic (the food menu and the table types), each in
// the hall in effect: list, get, create, update, remove (into the recycle bin), and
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

// The handlers of one catalog (kind: "food-item" | "table"; Model: its model).
// Each request works in its own hall (req.hallId): that hall's records, its
// recycle bin, its locks and its live channel.
function catalogOf(kind, Model) {
  const model = (req) => Model.forHall(req.hallId);
  const bin = (req) => require("../../services/recycleBin").recycleBin.forHall(req.hallId);
  const now = () => require("../../utils/clock").now();
  const tell = (hallId, id) => { try { require("../../services/liveHub").notifyChange(kind, String(id), String(hallId)); } catch { /* live updates are best effort */ } };
  const guard = (name, fn) => async (req, res) => {
    try { return await fn(req, res); } catch (err) {
      logWithSource(`Catalog.${kind}.${name}`, err);
      return res.status(500).json(SERVER_ERROR);
    }
  };
  // 423 when another tab holds the item's lock.
  const lockedBy = async (req, id) => require("../../middleware/lockGuard").holderOf(`${req.hallId}:${kind}:${id}`, req.get("X-Client-Id") || null);

  return {
    list: guard("list", async (req, res) => {
      const items = (await model(req).list()).map(toClient).sort((a, b) => byDescription.compare(a.description, b.description));
      return res.status(200).json({ ok: true, items });
    }),

    get: guard("get", async (req, res) => {
      const doc = await model(req).findById(req.params.id);
      if (!doc) return res.status(404).json(NOT_FOUND);
      return res.status(200).json({ ok: true, item: toClient(doc) });
    }),

    // From the address without money (req.hideMoney) no price is sent: a new
    // item starts at 0, a changed one keeps its own.
    create: guard("create", async (req, res) => {
      const input = normalizeCatalogItem(req.hideMoney ? { ...req.body, unitPrice: 0 } : req.body);
      if (!input.ok) return res.status(400).json({ ok: false, code: "INVALID", field: input.field, message: input.message });
      try {
        const doc = await model(req).create({ ...input.value, ...editorStamp(req) }, now());
        tell(req.hallId, doc._id);
        return res.status(201).json({ ok: true, item: toClient(doc) });
      } catch (err) {
        if (isDuplicate(err)) return res.status(409).json(DUPLICATE);
        throw err;
      }
    }),

    update: guard("update", async (req, res) => {
      const current = await model(req).findById(req.params.id);
      if (!current) return res.status(404).json(NOT_FOUND);
      const holder = await lockedBy(req, current._id);
      if (holder) return res.status(423).json(lockedAnswer(holder));
      const stale = checkVersion(current, req, toClient);
      if (stale) return res.status(409).json(stale);
      const input = normalizeCatalogItem(req.hideMoney ? { ...req.body, unitPrice: current.unitPrice } : req.body);
      if (!input.ok) return res.status(400).json({ ok: false, code: "INVALID", field: input.field, message: input.message });
      try {
        const saved = await model(req).replace(current._id, current, { ...input.value, ...editorStamp(req), updatedAt: nextStamp(current, now().getTime()) });
        if (!saved) return res.status(409).json(staleAnswer(toClient(await model(req).findById(current._id))));
        tell(req.hallId, saved._id);
        return res.status(200).json({ ok: true, item: toClient(saved) });
      } catch (err) {
        if (isDuplicate(err)) return res.status(409).json(DUPLICATE);
        throw err;
      }
    }),

    remove: guard("delete", async (req, res) => {
      const current = await model(req).findById(req.params.id);
      if (!current) return res.status(404).json(NOT_FOUND);
      const holder = await lockedBy(req, current._id);
      if (holder) return res.status(423).json(lockedAnswer(holder));
      const { descriptionKey, ...data } = current; // eslint-disable-line no-unused-vars
      const binId = await bin(req).put(kind, { refId: current._id, label: current.description, data: { ...data, _id: String(current._id) }, actor: req.actor });
      let removed = false;
      try { removed = await model(req).remove(current._id); } finally { if (!removed) await bin(req).drop(binId); }
      if (!removed) return res.status(404).json(NOT_FOUND);
      tell(req.hallId, current._id);
      return res.status(200).json({ ok: true });
    }),

    // The recycle bin's two steps for this kind.
    trashHooks: {
      async restore(entry) {
        const model = Model.forHall(entry.hallId);
        try {
          await model.restore(entry.data);
        } catch (err) {
          if (isDuplicate(err)) return { ok: false, status: 409, code: "DUPLICATE", message: `${DUPLICATE.message}. שנו את שם הפריט הקיים ונסו שוב` };
          throw err;
        }
        tell(entry.hallId, entry.refId);
        return { ok: true };
      },
      async purge() { return { failed: 0 }; },
    },
  };
}

const { FoodItemModel, TableModel } = require("./catalog.model");
const foodItems = catalogOf("food-item", FoodItemModel);
const tables = catalogOf("table", TableModel);
// The recycle bin restores each kind through its own catalog.
const { registerTrashKind } = require("../../services/recycleBin");
registerTrashKind("food-item", foodItems.trashHooks);
registerTrashKind("table", tables.trashHooks);

module.exports = { foodItems, tables, normalizeCatalogItem, toClient, MAX_DESCRIPTION, MAX_PRICE };
