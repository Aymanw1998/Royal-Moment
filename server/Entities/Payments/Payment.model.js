const api = require("../api");
const { ensureIndexes, collectionOf } = require("../../utils/ensureIndexes");

const store = { dbName: process.env.DB_NAME || "royal_moment", collection: "payments" };
const read = async (filter) => (await api.read({ ...store, filter: { ...filter, deletedAt: { $exists: false } } })).result;
const PaymentModelDef = {
  ...store,
  listActive: () => read({}),
  listFor: (bookingId) => read({ bookingId: String(bookingId) }),
  async findById(id) { return /^[a-f0-9]{24}$/i.test(id) ? (await read({ _id: id }))[0] || null : null; },
  async create(data) { return (await api.create({ ...store, data })).result; },
  async update(id, patch) {
    const { _id, ...newData } = patch;
    return (await api.updateExisting({ ...store, filter: { _id: id }, newData })).result;
  },
  async remove(id) { return (await api.delete({ ...store, filter: { _id: id } })).result.deletedCount === 1; },
  ensureIndexes: () => ensureIndexes(collectionOf(store), [
    { key: { bookingId: 1, paymentNumber: 1 }, options: { unique: true } },
  ]),
};

module.exports = { PaymentModelDef };
