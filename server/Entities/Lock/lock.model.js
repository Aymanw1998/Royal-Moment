// Item locks: one row per locked item, owned by a browser tab (clientId).
// `key` is unique, so only one tab can hold it (services/locks.js). A TTL
// index lets MongoDB drop a lapsed row by itself (expiresAt).
const { mongoose, modelFor, plain } = require("../db");
const { ensureIndexes } = require("../../utils/ensureIndexes");

const lockSchema = new mongoose.Schema({
  key: { type: String, required: true },
  clientId: { type: String, required: true },
  userId: { type: String, required: true },
  name: { type: String, required: true },
  acquiredAt: { type: Date, required: true },
  heartbeatAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
});

const Lock = modelFor("Lock", lockSchema, "Locks");

const LockModelDef = {
  async findByKey(key) { return plain(await Lock.findOne({ key: String(key) }).lean()); },
  // A conditional upsert: the filter matches a free row or the caller's own;
  // when another tab holds the key, MongoDB throws E11000 (the unique key).
  async acquire(filter, data) {
    return plain(await Lock.findOneAndUpdate(filter, { $set: data }, { new: true, upsert: true, runValidators: true }).lean());
  },
  // Only an existing row; null when there is none.
  async refresh(filter, data) {
    return plain(await Lock.findOneAndUpdate(filter, { $set: data }, { new: true }).lean());
  },
  async remove(filter) { return (await Lock.deleteMany(filter)).deletedCount; },
};

const LOCK_INDEXES = [
  { key: { key: 1 }, options: { unique: true } },
  { key: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
];
const ensureLockIndexes = (collection) => ensureIndexes(collection || Lock.collection, LOCK_INDEXES);

module.exports = { Lock, LockModelDef, LOCK_INDEXES, ensureLockIndexes };
