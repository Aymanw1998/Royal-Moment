// /api/food-items and /api/tables, signed in, inside the hall in effect.
//   GET    /      -> { ok, items } (by description, Hebrew order)
//   GET    /:id   -> { ok, item } | 404
//   POST   /      { description, unitPrice } -> 201 { ok, item } | 400 INVALID | 409 DUPLICATE
//   PUT    /:id   { description, unitPrice, baseVersion } -> { ok, item } | 404 | 409 STALE | 409 DUPLICATE | 423 LOCKED
//   DELETE /:id   -> { ok } (into the recycle bin) | 404 | 423 LOCKED
// item: { id, description, unitPrice, createdAt, updatedAt }; unitPrice in agorot.
const express = require("express");
const { createCatalogController } = require("./catalog.controller");

// One hall's router (model: that hall's catalog).
function createCatalogRouter({ kind, model, protect, notify, bin, holderOf, now }) {
  const c = createCatalogController({ kind, model, notify, bin, holderOf, now });
  const router = express.Router();
  if (protect.length) router.use(...protect);
  router.get("/", c.list);
  router.get("/:id", c.get);
  router.post("/", c.create);
  router.put("/:id", c.update);
  router.delete("/:id", c.remove);
  router.trashHooks = c.trashHooks;
  return router;
}

// A router per hall.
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

module.exports = { createCatalogRouter, mountCatalog };
