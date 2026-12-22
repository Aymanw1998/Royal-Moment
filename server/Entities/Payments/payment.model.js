// The payments of the bookings, per hall: forHall(hallId) for one hall; the
// model itself reads every hall. A payment's number is unique in its booking.
const { mongoose, modelFor, plain, plainAll, hallFilter, isId } = require("../db");
const { ensureIndexes } = require("../../utils/ensureIndexes");

const paymentSchema = new mongoose.Schema({
  hallId: { type: String, required: true },
  bookingId: { type: String, required: true },
  paymentNumber: { type: Number },
  paymentDate: { type: String },
  dueDate: { type: String, default: null },
  amount: { type: Number },
  method: { type: String },
  type: { type: String, enum: ["deposit", "partial", "final", "refund"] },
  reference: { type: String },
  notes: { type: String },
  deletedAt: { type: Date },
  createdAt: { type: Date },
  createdBy: { type: String },
  updatedAt: { type: Date },
  updatedBy: { type: String },
});

const Payment = modelFor("Payment", paymentSchema, "payments");
const INDEXES = [{ key: { bookingId: 1, paymentNumber: 1 }, options: { unique: true } }];

function createPaymentModel(hallId = null) {
  const hall = hallId === null ? {} : hallFilter(hallId);
  const read = async (filter) => plainAll(await Payment.find({ ...filter, ...hall, deletedAt: { $exists: false } }).lean());
  const own = (id) => (isId(String(id)) ? { _id: String(id), ...hall } : null);
  return {
    forHall: (id) => createPaymentModel(id),
    listActive: () => read({}),
    listFor: (bookingId) => read({ bookingId: String(bookingId) }),
    async findById(id) { return isId(id) ? (await read({ _id: id }))[0] || null : null; },
    async create(data) { return plain(await Payment.create({ ...data, ...hall })); },
    async update(id, patch) {
      const filter = own(id);
      if (!filter) return null;
      const { _id, hallId: _hall, ...set } = patch; // eslint-disable-line no-unused-vars
      return plain(await Payment.findOneAndUpdate(filter, { $set: set }, { new: true, runValidators: true }).lean());
    },
    async remove(id) {
      const filter = own(id);
      return filter ? (await Payment.deleteOne(filter)).deletedCount === 1 : false;
    },
    ensureIndexes: () => ensureIndexes(Payment.collection, INDEXES),
  };
}

const PaymentModelDef = createPaymentModel();

module.exports = { Payment, PaymentModelDef, createPaymentModel };
