// The halls. Each hall's data (users, menu, tables, events, payments,
// settings, recycle bin) carries its hallId. Fields: name, address, phone,
// businessNumber, logoExt ("" | "png" | "jpg"), logoVersion, active,
// parentId (a business with branches, hidden for now: always null),
// legacyLogo (the first hall, made from the data before halls: it shows the
// bundled logo until it has its own), createdAt, updatedAt.
const mongoose = require("mongoose");
const api = require("../api");

const HallModelDef = { dbName: process.env.DB_NAME || "royal_moment", collection: "halls" };
const where = { dbName: HallModelDef.dbName, collection: HallModelDef.collection };
const idFilter = (id) => (mongoose.isValidObjectId(id) && /^[0-9a-f]{24}$/i.test(String(id)) ? { _id: String(id) } : null);

Object.assign(HallModelDef, {
  async list() { return (await api.read({ ...where, filter: {} })).result || []; },
  async findById(id) {
    const filter = idFilter(id);
    return filter ? (await api.read({ ...where, filter })).result?.[0] || null : null;
  },
  async create(data, now = new Date()) {
    return (await api.create({ ...where, data: { active: true, logoExt: "", logoVersion: 0, parentId: null, ...data, createdAt: now, updatedAt: now } })).result;
  },
  async update(id, patch) {
    const filter = idFilter(id);
    return filter ? (await api.updateExisting({ ...where, filter, newData: { ...patch, updatedAt: new Date() } })).result || null : null;
  },
  async remove(id) {
    const filter = idFilter(id);
    return filter ? ((await api.delete({ ...where, filter })).result?.deletedCount || 0) > 0 : false;
  },
});

module.exports = { HallModelDef };
