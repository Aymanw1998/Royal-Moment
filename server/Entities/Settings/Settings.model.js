// The business settings: one document per hall, { key: "business", hallId, ...settings, updatedAt, updatedBy }.
const api = require("../api");
const { scopedApi } = require("../hallScope");

const store = { dbName: process.env.DB_NAME || "royal_moment", collection: "settings" };
const FILTER = { key: "business" };

// db: one hall's view of the data layer (forHall); the settings are always a hall's.
function createSettingsModel(db = api) {
  return {
    ...store,
    forHall: (hallId) => createSettingsModel(scopedApi(db, hallId)),
    async get() {
      const res = await db.read({ ...store, filter: FILTER });
      return res?.result?.[0] || null;
    },
    async save(data) {
      const res = await db.update({ ...store, filter: FILTER, newData: { ...data, ...FILTER } });
      return res?.result || null;
    },
  };
}

const SettingsModelDef = createSettingsModel();

module.exports = { SettingsModelDef, createSettingsModel };
