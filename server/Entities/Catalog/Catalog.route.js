// /api/food-items and /api/tables (spec §7 stage 3), signed in.
//   GET    /      -> { ok, items } (by description, Hebrew order)
//   GET    /:id   -> { ok, item } | 404
//   POST   /      { description, unitPrice } -> 201 { ok, item } | 400 INVALID | 409 DUPLICATE
//   PUT    /:id   { description, unitPrice, baseVersion } -> { ok, item } | 404 | 409 STALE | 409 DUPLICATE | 423 LOCKED
//   DELETE /:id   -> { ok } (into the recycle bin) | 404 | 423 LOCKED
// item: { id, description, unitPrice, createdAt, updatedAt }; unitPrice in agorot.
const express = require("express");
const { normalizeCatalogItem } = require("../../services/catalog");
const { checkVersion, staleAnswer, nextStamp, editorStamp, lockedAnswer } = require("../../middleware/lockGuard");
const { logWithSource } = require("../../middleware/logger");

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

function createCatalogRouter({ kind, model, protect, notify = () => {}, bin, holderOf, now = () => new Date() }) {
  const router = express.Router();
  if (protect.length) router.use(...protect);
  const tell = (id) => { try { notify(kind, String(id)); } catch { /* live updates are best effort */ } };
  const guard = (name, fn) => async (req, res) => {
    try { return await fn(req, res); } catch (err) {
      logWithSource(`Catalog.${kind}.${name}`, err);
      return res.status(500).json(SERVER_ERROR);
    }
  };
  // 423 when another tab holds the item's lock.
  const lockedBy = async (req, id) => holderOf(`${kind}:${id}`, req.get("X-Client-Id") || null);

  router.get("/", guard("list", async (req, res) => {
    const items = (await model.list()).map(toClient).sort((a, b) => byDescription.compare(a.description, b.description));
    return res.status(200).json({ ok: true, items });
  }));

  router.get("/:id", guard("get", async (req, res) => {
    const doc = await model.findById(req.params.id);
    if (!doc) return res.status(404).json(NOT_FOUND);
    return res.status(200).json({ ok: true, item: toClient(doc) });
  }));

  router.post("/", guard("create", async (req, res) => {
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
  }));

  router.put("/:id", guard("update", async (req, res) => {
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
  }));

  router.delete("/:id", guard("delete", async (req, res) => {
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
  }));

  // The recycle bin's two steps for this kind.
  router.trashHooks = {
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
  };

  return router;
}

// /api/food-items and /api/tables: inside the hall in effect, a router per hall.
function mountCatalog(kind, model, deps = {}) {
  const { recycleBin, registerTrashKind } = require("../../services/recycleBin");
  const { perHall, trashHooksPerHall } = require("../perHall");
  const {
    protect = require("../../middleware/loadActor").protectHall, bin = recycleBin, register = registerTrashKind,
    holderOf = require("../../middleware/lockGuard").holderOf, notify = require("../../services/liveHub").notifyChange, now,
  } = deps;
  const routers = perHall((hallId) => createCatalogRouter({
    kind, model: model.forHall(hallId), protect: [], bin: bin.forHall(hallId),
    holderOf: (key, clientId) => holderOf(`${hallId}:${key}`, clientId),
    notify: (entity, id) => notify(entity, id, hallId), ...(now ? { now } : {}),
  }));
  register(kind, trashHooksPerHall(routers));
  const router = express.Router();
  router.use(...protect, routers);
  return router;
}

module.exports = { createCatalogRouter, mountCatalog, toClient };
