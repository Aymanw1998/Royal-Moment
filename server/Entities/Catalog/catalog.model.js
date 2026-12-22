// The catalogs, per hall: the food menu (food_items) and the table types
// (tables). An item: description, descriptionKey (the description with case
// and spaces folded: unique inside its hall), unitPrice (agorot), createdAt,
// updatedAt, updatedBy, updatedByName. A deleted item lives in the recycle
// bin, not here.
const { mongoose, modelFor, plain, plainAll, hallFilter, isId } = require("../db");
const { ensureIndexes } = require("../../utils/ensureIndexes");
const { sameVersion } = require("../../middleware/lockGuard");

const collapse = (text) => String(text).replace(/\s+/g, " ").trim();
// Two descriptions are the same item when they differ only in case or spaces.
const descriptionKey = (text) => collapse(text).toLocaleLowerCase("he");

const itemSchema = () => new mongoose.Schema({
  hallId: { type: String, required: true },
  description: { type: String, required: true },
  descriptionKey: { type: String, required: true },
  unitPrice: { type: Number, required: true, min: 0 },
  createdAt: { type: Date },
  updatedAt: { type: Date },
  updatedBy: { type: String },
  updatedByName: { type: String },
});

// A description is unique inside its hall (two halls may both serve "בשר").
const INDEXES = [{ key: { hallId: 1, descriptionKey: 1 }, options: { unique: true } }];

const withKey = (data) => ({ ...data, ...(data.description !== undefined && { descriptionKey: descriptionKey(data.description) }) });

function catalogModel(Model) {
  function forHall(hallId) {
    const hall = hallFilter(hallId);
    const own = (id) => (isId(id) ? { _id: id, ...hall } : null);
    return {
      async list() { return plainAll(await Model.find(hall).lean()); },
      async findById(id) {
        const filter = own(id);
        return filter ? plain(await Model.findOne(filter).lean()) : null;
      },
      // Throws the E11000 error (code 11000) when the description is taken.
      async create(data, now = new Date()) {
        return plain(await Model.create({ ...withKey(data), createdAt: now, updatedAt: now, ...hall }));
      },
      // Compare-and-set on the updatedAt that was read; null when it changed or is gone.
      async replace(id, current, patch) {
        const filter = own(id);
        if (!filter) return null;
        const { _id, hallId, ...set } = withKey(patch); // eslint-disable-line no-unused-vars
        return plain(await Model.findOneAndUpdate(sameVersion(filter, current), { $set: set }, { new: true, runValidators: true }).lean());
      },
      async remove(id) {
        const filter = own(id);
        return filter ? (await Model.deleteOne(filter)).deletedCount > 0 : false;
      },
      // Puts a recycle-bin copy back under its own id.
      async restore(doc) {
        const { _id, ...rest } = doc;
        await Model.create({ ...withKey(rest), _id: String(_id), ...hall });
        return true;
      },
    };
  }
  return { forHall, ensureIndexes: () => ensureIndexes(Model.collection, INDEXES) };
}

const FoodItem = modelFor("FoodItem", itemSchema(), "food_items");
const Table = modelFor("Table", itemSchema(), "tables");
const FoodItemModel = catalogModel(FoodItem);
const TableModel = catalogModel(Table);

module.exports = { FoodItem, Table, FoodItemModel, TableModel, descriptionKey, CATALOG_INDEXES: INDEXES };
