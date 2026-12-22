const api = require("../api");
const { sameVersion } = require("../../middleware/lockGuard");
const { ensureIndexes, collectionOf } = require("../../utils/ensureIndexes");
const { TAKES_TIME } = require("../../services/bookings");

const { scopedApi } = require("../hallScope");

const store = { dbName: process.env.DB_NAME || "royal_moment", collection: "bookings" };
// db: the data layer (Entities/api.js), or one hall's view of it (hallScope).
// forHall(hallId) gives the same model for one hall; the model itself (every
// hall) is for the timers and the move to halls only.
function createBookingModel(db = api) {
  const read = async (filter) => (await db.read({ ...store, filter: { ...filter, deletedAt: { $exists: false } } })).result;
  const list = () => read({});
  return {
  ...store, list, listActive: list, listAll: list,
  forHall: (hallId) => createBookingModel(scopedApi(db, hallId)),
  async findById(id) { return /^[a-f0-9]{24}$/i.test(id) ? (await read({ _id: id }))[0] || null : null; },
  async findByNumber(number) { return (await read({ bookingNumber: Number(number) }))[0] || null; },
  async findByRequestId(requestId) { return (await read({ requestId }))[0] || null; },
  async takingTime(dates, exceptId) {
    return read({ "event.date": { $in: dates }, status: { $in: TAKES_TIME }, ...(exceptId && { _id: { $ne: exceptId } }) });
  },
  async create(data) { return (await db.create({ ...store, data })).result; },
  async replace(id, current, patch) {
    const { _id, ...newData } = patch;
    return (await db.updateExisting({ ...store, filter: sameVersion({ _id: id }, current), newData })).result;
  },
  async remove(id, current) {
    return (await db.delete({ ...store, filter: sameVersion({ _id: id }, current) })).result.deletedCount === 1;
  },
  async restore(doc) { return this.create(doc); },
  ensureIndexes: () => ensureIndexes(collectionOf(store), [
    { key: { bookingNumber: 1 }, options: { unique: true } },
    { key: { hallId: 1, requestId: 1 }, options: { unique: true, partialFilterExpression: { requestId: { $type: "string" } } } },
    { key: { hallId: 1, "event.date": 1, status: 1 } },
  ]),
  };
}

const BookingModelDef = createBookingModel();

module.exports = { BookingModelDef, createBookingModel };
