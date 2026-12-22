// The recycle bin: a deleted record is kept here 30 days, then deleted for
// good (services/recycleBin.js). The record leaves its own collection at once,
// so every list, search and count stays as it was; restoring puts it back
// with the same _id.
//   kind (registered in services/recycleBin.js), refId (the record's _id),
//   label, data (the record as it was), extras (what went with it, per kind),
//   deletedAt, deletedBy ({ tz, name }), hallId.
const { mongoose, modelFor, plain, plainAll, hallFilter, isId } = require("../db");

const KEEP_DAYS = 30;

const trashSchema = new mongoose.Schema({
  hallId: { type: String },
  kind: { type: String, required: true },
  refId: { type: String },
  label: { type: String },
  data: { type: mongoose.Schema.Types.Mixed },
  extras: { type: mongoose.Schema.Types.Mixed },
  deletedAt: { type: Date },
  deletedBy: { tz: String, name: String },
});

const Trash = modelFor("Trash", trashSchema, "recycle_bin");

// hallId: one hall's bin; null: every hall's (the daily purge).
function createTrashModel(hallId = null) {
  const hall = hallId === null ? {} : hallFilter(hallId);
  const own = (id) => (isId(String(id)) ? { _id: String(id), ...hall } : null);
  return {
    forHall: (id) => createTrashModel(id),
    async create(data) { return plain(await Trash.create({ ...data, ...hall })); },
    async find(filter = {}) { return plainAll(await Trash.find({ ...filter, ...hall }).lean()); },
    async findById(id) {
      const filter = own(id);
      return filter ? plain(await Trash.findOne(filter).lean()) : null;
    },
    async remove(id) {
      const filter = own(id);
      return filter ? (await Trash.deleteOne(filter)).deletedCount > 0 : false;
    },
  };
}

const TrashModelDef = createTrashModel();

module.exports = { Trash, TrashModelDef, KEEP_DAYS };
