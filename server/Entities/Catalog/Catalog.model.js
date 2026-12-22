// A catalog collection (food_items, tables): description, descriptionKey
// (unique: case and spaces ignored), unitPrice (agorot), createdAt, updatedAt,
// updatedBy, updatedByName. A deleted item lives in the recycle bin, not here.
const mongoose = require("mongoose");
const api = require("../api");
const { ensureIndexes, collectionOf } = require("../../utils/ensureIndexes");
const { descriptionKey } = require("../../services/catalog");
const { sameVersion } = require("../../middleware/lockGuard");

const { scopedApi } = require("../hallScope");

// A description is unique inside its hall (two halls may both serve "בשר").
const INDEXES = [{ key: { hallId: 1, descriptionKey: 1 }, options: { unique: true } }];

// db: the data layer, or one hall's view of it; forHall(hallId) for one hall.
function createCatalogModel(collection, db = api) {
  const def = { dbName: process.env.DB_NAME || "royal_moment", collection };
  const where = { dbName: def.dbName, collection };
  const idFilter = (id) => (mongoose.isValidObjectId(id) && /^[0-9a-f]{24}$/i.test(String(id)) ? { _id: String(id) } : null);
  const withKey = (data) => ({ ...data, descriptionKey: descriptionKey(data.description) });

  return {
    ...def,
    forHall: (hallId) => createCatalogModel(collection, scopedApi(db, hallId)),
    async list() {
      return (await db.read({ ...where, filter: {} }))?.result || [];
    },
    async findById(id) {
      const filter = idFilter(id);
      if (!filter) return null;
      return (await db.read({ ...where, filter }))?.result?.[0] || null;
    },
    // Throws the E11000 error (code 11000) when the description is taken.
    async create(data, now = new Date()) {
      return (await db.create({ ...where, data: { ...withKey(data), createdAt: now, updatedAt: now } }))?.result || null;
    },
    // Compare-and-set on the updatedAt that was read; null when it changed or is gone.
    async replace(id, current, patch) {
      const filter = idFilter(id);
      if (!filter) return null;
      return (await db.updateExisting({ ...where, filter: sameVersion(filter, current), newData: withKey(patch) }))?.result || null;
    },
    async remove(id) {
      const filter = idFilter(id);
      if (!filter) return false;
      return ((await db.delete({ ...where, filter }))?.result?.deletedCount || 0) > 0;
    },
    // Puts a recycle-bin copy back under its own id.
    async restore(doc) {
      const { _id, ...rest } = doc;
      await db.create({ ...where, data: { _id: new mongoose.Types.ObjectId(String(_id)), ...withKey(rest) } });
      return true;
    },
    ensureIndexes: () => ensureIndexes(collectionOf(def), INDEXES),
  };
}

const FoodItemModel = createCatalogModel("food_items");
const TableModel = createCatalogModel("tables");

module.exports = { createCatalogModel, FoodItemModel, TableModel, CATALOG_INDEXES: INDEXES };
