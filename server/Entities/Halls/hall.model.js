// The halls. Each hall's data (users, menu, tables, events, payments,
// settings, recycle bin) carries its hallId.
//   parentId: a business with branches, hidden for now (always null).
//   legacyLogo: the first hall, made from the data before halls: it shows
//   the bundled logo until it has its own.
const { mongoose, modelFor, plain, plainAll, isId } = require("../db");

const hallSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  address: { type: String },
  phone: { type: String },
  businessNumber: { type: String },
  logoExt: { type: String, enum: ["", "png", "jpg"], default: "" },
  logoVersion: { type: Number, default: 0 },
  active: { type: Boolean, default: true },
  parentId: { type: String, default: null },
  legacyLogo: { type: Boolean },
  createdAt: { type: Date },
  updatedAt: { type: Date },
});

const Hall = modelFor("Hall", hallSchema, "halls");

const HallModelDef = {
  async list() { return plainAll(await Hall.find({}).lean()); },
  async findById(id) { return isId(id) ? plain(await Hall.findById(id).lean()) : null; },
  async create(data, now = new Date()) {
    return plain(await Hall.create({ ...data, createdAt: now, updatedAt: now }));
  },
  // Only an existing hall (never creates one).
  async update(id, patch) {
    if (!isId(id)) return null;
    return plain(await Hall.findByIdAndUpdate(id, { $set: { ...patch, updatedAt: new Date() } }, { new: true, runValidators: true }).lean());
  },
  async remove(id) {
    return isId(id) ? (await Hall.deleteOne({ _id: id })).deletedCount > 0 : false;
  },
};

module.exports = { Hall, HallModelDef };
