// /api/food-items and /api/tables, signed in, inside the hall in effect.
//   GET    /      -> { ok, items } (by description, Hebrew order)
//   GET    /:id   -> { ok, item } | 404
//   POST   /      { description, unitPrice } -> 201 { ok, item } | 400 INVALID | 409 DUPLICATE
//   PUT    /:id   { description, unitPrice, baseVersion } -> { ok, item } | 404 | 409 STALE | 409 DUPLICATE | 423 LOCKED
//   DELETE /:id   -> { ok } (into the recycle bin) | 404 | 423 LOCKED
// item: { id, description, unitPrice, createdAt, updatedAt }; unitPrice in agorot.
const express = require("express");
const { protectHall } = require("../../middleware/loadActor");
const { foodItems, tables } = require("./catalog.controller");

const foodItemsRouter = express.Router();
foodItemsRouter.use(...protectHall);
foodItemsRouter.get("/", foodItems.list);
foodItemsRouter.get("/:id", foodItems.get);
foodItemsRouter.post("/", foodItems.create);
foodItemsRouter.put("/:id", foodItems.update);
foodItemsRouter.delete("/:id", foodItems.remove);

const tablesRouter = express.Router();
tablesRouter.use(...protectHall);
tablesRouter.get("/", tables.list);
tablesRouter.get("/:id", tables.get);
tablesRouter.post("/", tables.create);
tablesRouter.put("/:id", tables.update);
tablesRouter.delete("/:id", tables.remove);

module.exports = { foodItemsRouter, tablesRouter };
