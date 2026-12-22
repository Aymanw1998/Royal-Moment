// The business settings: one document per hall, { key: "business", hallId,
// ...settings, updatedAt, updatedBy }. The values are checked by
// services/businessSettings (normalizeSettings) before they are saved.
const { mongoose, modelFor, plain, hallFilter } = require("../db");

const settingsSchema = new mongoose.Schema({
  key: { type: String, required: true, enum: ["business"] },
  hallId: { type: String, required: true },
  vat: { rate: Number, included: Boolean },
  hallPrice: { type: Number },
  paymentMethods: { type: [String], default: undefined },
  eventTypes: { type: [new mongoose.Schema({ id: String, name: String }, { _id: false })], default: undefined },
  reminders: { daysBefore: { type: [Number], default: undefined } },
  // From before: kept as they are, no longer written.
  business: { type: mongoose.Schema.Types.Mixed },
  documentTexts: { type: mongoose.Schema.Types.Mixed },
  updatedAt: { type: Date },
  updatedBy: { type: String },
});

const Settings = modelFor("Settings", settingsSchema, "settings");
const KEY = { key: "business" };

// The settings are always a hall's: the model without a hall only gives forHall.
function settingsOf(hallId) {
  const filter = { ...KEY, ...hallFilter(hallId) };
  return {
    async get() { return plain(await Settings.findOne(filter).lean()); },
    // Sets the values on the hall's document, made on the first save.
    async save(data) {
      return plain(await Settings.findOneAndUpdate(filter, { $set: { ...data, ...filter } }, { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }).lean());
    },
  };
}

const needsHall = () => { throw new Error("a hall is required"); };
const SettingsModelDef = { forHall: settingsOf, get: needsHall, save: needsHall };

module.exports = { Settings, SettingsModelDef };
