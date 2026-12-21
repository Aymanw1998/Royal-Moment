// The business settings: one document, { key: "business", ...settings, updatedAt, updatedBy }.
const api = require("../api");

const SettingsModelDef = { dbName: process.env.DB_NAME || "royal_moment", collection: "settings" };
const FILTER = { key: "business" };

SettingsModelDef.get = async function () {
  const res = await api.read({ dbName: this.dbName, collection: this.collection, filter: FILTER });
  return res?.result?.[0] || null;
};
SettingsModelDef.save = async function (data) {
  const res = await api.update({ dbName: this.dbName, collection: this.collection, filter: FILTER, newData: { ...data, ...FILTER } });
  return res?.result || null;
};

module.exports = { SettingsModelDef };
