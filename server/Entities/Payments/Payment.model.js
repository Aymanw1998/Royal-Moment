const api = require("../api");
const { ensureIndexes, collectionOf } = require("../../utils/ensureIndexes");

const { scopedApi } = require("../hallScope");

const store = { dbName: process.env.DB_NAME || "royal_moment", collection: "payments" };
// Like Booking.model: forHall(hallId) for one hall; the model itself for every hall.
function createPaymentModel(db = api) {
  const read = async (filter) => (await db.read({ ...store, filter: { ...filter, deletedAt: { $exists: false } } })).result;
  return {
  ...store,
  forHall: (hallId) => createPaymentModel(scopedApi(db, hallId)),
  listActive: () => read({}),
  listFor: (bookingId) => read({ bookingId: String(bookingId) }),
  async findById(id) { return /^[a-f0-9]{24}$/i.test(id) ? (await read({ _id: id }))[0] || null : null; },
  async create(data) { return (await db.create({ ...store, data })).result; },
  async update(id, patch) {
    const { _id, ...newData } = patch;
    return (await db.updateExisting({ ...store, filter: { _id: id }, newData })).result;
  },
  async remove(id) { return (await db.delete({ ...store, filter: { _id: id } })).result.deletedCount === 1; },
  ensureIndexes: () => ensureIndexes(collectionOf(store), [
    { key: { bookingId: 1, paymentNumber: 1 }, options: { unique: true } },
  ]),
  };
}

const PaymentModelDef = createPaymentModel();

module.exports = { PaymentModelDef, createPaymentModel };
