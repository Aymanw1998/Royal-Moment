const api = require("../api");
const { sameVersion } = require("../../middleware/lockGuard");
const { ensureIndexes, collectionOf } = require("../../utils/ensureIndexes");
const { TAKES_TIME } = require("../../services/bookings");

const store = { dbName: process.env.DB_NAME || "royal_moment", collection: "bookings" };
const read = async (filter) => (await api.read({ ...store, filter: { ...filter, deletedAt: { $exists: false } } })).result;
const list = () => read({});
const BookingModelDef = {
  ...store, list, listActive: list,
  async findById(id) { return /^[a-f0-9]{24}$/i.test(id) ? (await read({ _id: id }))[0] || null : null; },
  async findByNumber(number) { return (await read({ bookingNumber: Number(number) }))[0] || null; },
  async findByRequestId(requestId) { return (await read({ requestId }))[0] || null; },
  async takingTime(dates, exceptId) {
    return read({ "event.date": { $in: dates }, status: { $in: TAKES_TIME }, ...(exceptId && { _id: { $ne: exceptId } }) });
  },
  async create(data) { return (await api.create({ ...store, data })).result; },
  async replace(id, current, patch) {
    const { _id, ...newData } = patch;
    return (await api.updateExisting({ ...store, filter: sameVersion({ _id: id }, current), newData })).result;
  },
  async remove(id, current) {
    return (await api.delete({ ...store, filter: sameVersion({ _id: id }, current) })).result.deletedCount === 1;
  },
  async restore(doc) { return this.create(doc); },
  ensureIndexes: () => ensureIndexes(collectionOf(store), [
    { key: { bookingNumber: 1 }, options: { unique: true } },
    { key: { requestId: 1 }, options: { unique: true, partialFilterExpression: { requestId: { $type: "string" } } } },
    { key: { "event.date": 1, status: 1 } },
  ]),
};

module.exports = { BookingModelDef };
